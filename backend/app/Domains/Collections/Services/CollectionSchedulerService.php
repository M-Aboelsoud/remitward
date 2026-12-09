<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionRule;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Services\InvoiceStateService;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\AuditActorType;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentPromiseStatus;
use Illuminate\Support\Carbon;

/**
 * Idempotent collections task generator.
 * 1. Promotes overdue invoices & expired active payment promises.
 * 2. Auto-suppresses queued tasks whose invoices are no longer eligible.
 * 3. Queues at most one stage-accurate follow-up task per eligible invoice.
 */
final class CollectionSchedulerService
{
    public function __construct(
        private readonly InvoiceStateService $stateService,
        private readonly CollectionRuleService $ruleService,
        private readonly SuppressionGuard $suppressionGuard,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * @return array{
     *   broken_promises: int,
     *   suppressed_tasks: int,
     *   tasks_created: int,
     *   invoices_blocked: int
     * }
     */
    public function runForOrganization(Organization $organization): array
    {
        $this->stateService->syncOverdueStatuses($organization);
        $rules = $this->ruleService->ensureDefaults($organization)
            ->filter(static fn (CollectionRule $r): bool => $r->is_active)
            ->sortBy('trigger_days_offset')
            ->values();

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $todayDate = $todayLocal->toDateString();

        // 1. Mark overdue active promises as broken
        $expiredPromises = PaymentPromise::query()
            ->where('organization_id', $organization->id)
            ->where('status', PaymentPromiseStatus::Active->value)
            ->whereDate('promised_date', '<', $todayDate)
            ->get();

        $brokenPromises = 0;

        foreach ($expiredPromises as $promise) {
            $promise->status = PaymentPromiseStatus::Broken;
            $promise->resolved_at = now();
            $promise->save();
            $brokenPromises++;

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'promise.broken',
                entityType: 'payment_promise',
                entityId: $promise->id,
                afterData: [
                    'invoice_id' => $promise->invoice_id,
                    'promised_date' => $promise->promised_date->toDateString(),
                    'promised_amount' => $promise->promised_amount,
                ],
                actorType: AuditActorType::System,
            );
        }

        // 2. Re-validate existing open tasks against SuppressionGuard
        $openTasks = CollectionTask::query()
            ->with(['invoice.customer'])
            ->where('organization_id', $organization->id)
            ->whereIn('status', CollectionTaskStatus::openQueueValues())
            ->get();

        $suppressedTasks = 0;

        foreach ($openTasks as $task) {
            $invoice = $task->invoice;

            if (! $invoice instanceof Invoice) {
                continue;
            }

            $decision = $this->suppressionGuard->evaluate($invoice, $todayLocal, forLiveDispatch: false);

            if (! $decision->allowed) {
                $task->status = CollectionTaskStatus::Suppressed;
                $task->suppression_reason = $decision->reasonCode;
                $task->save();
                $suppressedTasks++;
            }
        }

        if ($rules->isEmpty()) {
            return [
                'broken_promises' => $brokenPromises,
                'suppressed_tasks' => $suppressedTasks,
                'tasks_created' => 0,
                'invoices_blocked' => 0,
            ];
        }

        // 3. Evaluate candidate unpaid invoices against the highest matching active cadence rule
        $invoices = Invoice::query()
            ->with('customer')
            ->where('organization_id', $organization->id)
            ->whereIn('status', [
                InvoiceStatus::Open->value,
                InvoiceStatus::PartiallyPaid->value,
                InvoiceStatus::Overdue->value,
            ])
            ->where('outstanding_amount', '>', '0.0000')
            ->get();

        $tasksCreated = 0;
        $invoicesBlocked = 0;

        foreach ($invoices as $invoice) {
            $dueLocal = Carbon::parse($invoice->due_date->toDateString(), $organization->timezone)->startOfDay();
            $daysFromDue = (int) round($dueLocal->diffInDays($todayLocal, false));

            /** @var CollectionRule|null $matchedRule */
            $matchedRule = null;

            foreach ($rules as $rule) {
                if ($daysFromDue >= $rule->trigger_days_offset) {
                    $matchedRule = $rule;
                }
            }

            if ($matchedRule === null) {
                continue;
            }

            // Skip if this exact rule step was already scheduled/handled for this invoice
            $alreadyExistsForRule = CollectionTask::query()
                ->where('organization_id', $organization->id)
                ->where('invoice_id', $invoice->id)
                ->where('collection_rule_id', $matchedRule->id)
                ->exists();

            if ($alreadyExistsForRule) {
                continue;
            }

            // Avoid stacking a second open task while an earlier step awaits action
            $hasOpenTask = CollectionTask::query()
                ->where('organization_id', $organization->id)
                ->where('invoice_id', $invoice->id)
                ->whereIn('status', CollectionTaskStatus::openQueueValues())
                ->exists();

            if ($hasOpenTask) {
                continue;
            }

            $decision = $this->suppressionGuard->evaluate($invoice, $todayLocal, forLiveDispatch: false);

            if (! $decision->allowed) {
                $invoicesBlocked++;

                continue;
            }

            CollectionTask::query()->create([
                'organization_id' => $organization->id,
                'customer_id' => $invoice->customer_id,
                'invoice_id' => $invoice->id,
                'collection_rule_id' => $matchedRule->id,
                'trigger_days_offset' => $matchedRule->trigger_days_offset,
                'tone' => $matchedRule->tone,
                'scheduled_for' => $todayDate,
                'status' => CollectionTaskStatus::PendingDraft,
            ]);

            $tasksCreated++;
        }

        return [
            'broken_promises' => $brokenPromises,
            'suppressed_tasks' => $suppressedTasks,
            'tasks_created' => $tasksCreated,
            'invoices_blocked' => $invoicesBlocked,
        ];
    }
}
