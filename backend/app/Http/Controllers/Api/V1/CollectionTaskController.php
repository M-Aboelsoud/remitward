<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Services\CollectionSchedulerService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CollectionTaskController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly CollectionSchedulerService $scheduler,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $status = $request->query('status');
        $perPage = min(max((int) $request->query('per_page', '25'), 1), 100);

        $query = CollectionTask::query()
            ->with([
                'customer:id,company_name,email,collections_paused',
                'invoice:id,invoice_number,due_date,currency,outstanding_amount,status,is_sample',
                'rule:id,name',
            ])
            ->orderByDesc('id');

        if (is_string($status) && CollectionTaskStatus::tryFrom($status) !== null) {
            $query->where('status', $status);
        }

        $paginator = $query->paginate($perPage);
        $organization = $this->tenantContext->organization();
        $hasPaymentDetails = trim((string) ($organization->payment_instructions ?? '')) !== ''
            || trim((string) ($organization->payment_link ?? '')) !== '';
        $currentPaymentHash = sha1(
            trim((string) ($organization->payment_instructions ?? '')).'|'.trim((string) ($organization->payment_link ?? ''))
        );

        $items = $paginator->getCollection()->map(static fn (CollectionTask $task): array => [
            'id' => $task->id,
            'invoice_id' => $task->invoice_id,
            'invoice_number' => $task->invoice->invoice_number ?? null,
            'invoice_due_date' => $task->invoice?->due_date->toDateString(),
            'invoice_status' => $task->invoice?->status->value,
            'invoice_is_sample' => $task->invoice->is_sample ?? false,
            'outstanding_amount' => $task->invoice !== null
                ? MoneyMath::toDisplay($task->invoice->outstanding_amount)
                : '0.00',
            'currency' => $task->invoice->currency ?? 'USD',
            'customer_id' => $task->customer_id,
            'customer_name' => $task->customer->company_name ?? 'Unknown',
            'customer_email' => $task->customer->email ?? null,
            'rule_name' => $task->rule->name ?? 'Manual Follow-Up',
            'trigger_days_offset' => $task->trigger_days_offset,
            'tone' => $task->tone->value,
            'scheduled_for' => $task->scheduled_for->toDateString(),
            'status' => $task->status->value,
            'payment_details_outdated' => $hasPaymentDetails
                && in_array($task->status, [CollectionTaskStatus::PendingApproval, CollectionTaskStatus::Approved], true)
                && (
                    ! is_array($task->ai_context_json)
                    || ($task->ai_context_json['payment_details_hash'] ?? null) !== $currentPaymentHash
                ),
            'suppression_reason' => $task->suppression_reason,
            'draft_subject' => $task->draft_subject,
            'draft_body' => $task->draft_body,
            'ai_rationale' => is_array($task->ai_context_json) && is_string($task->ai_context_json['rationale'] ?? null)
                ? $task->ai_context_json['rationale']
                : null,
            'ai_provider' => is_array($task->ai_context_json) && is_string($task->ai_context_json['provider'] ?? null)
                ? $task->ai_context_json['provider']
                : null,
            'approved_at' => $task->approved_at?->toIso8601String(),
            'sent_at' => $task->sent_at?->toIso8601String(),
            'created_at' => $task->created_at?->toIso8601String(),
        ])->values();

        return response()->json([
            'data' => $items,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function runScheduler(): JsonResponse
    {
        $summary = $this->scheduler->runForOrganization($this->tenantContext->organization());

        return response()->json(['summary' => $summary]);
    }

    public function skip(Request $request, int $taskId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:120'],
        ]);

        $organization = $this->tenantContext->organization();
        $task = CollectionTask::query()->findOrFail($taskId);

        if (! in_array($task->status->value, CollectionTaskStatus::openQueueValues(), true)) {
            return response()->json([
                'message' => "Cannot skip a task in '{$task->status->value}' status.",
            ], 422);
        }

        $previous = $task->status->value;
        $task->status = CollectionTaskStatus::Skipped;
        $task->suppression_reason = $validated['reason'] ?? 'skipped_by_user';
        $task->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_task.skipped',
            entityType: 'collection_task',
            entityId: $task->id,
            beforeData: ['status' => $previous],
            afterData: ['status' => $task->status->value, 'reason' => $task->suppression_reason],
            userId: $actor->id,
            request: $request,
        );

        return response()->json([
            'task' => [
                'id' => $task->id,
                'status' => $task->status->value,
                'suppression_reason' => $task->suppression_reason,
            ],
        ]);
    }
}
