<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\Dispute;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Services\InvoiceStateService;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\DisputeReason;
use App\Support\Enums\DisputeStatus;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class PromiseAndDisputeService
{
    public function __construct(
        private readonly InvoiceStateService $stateService,
        private readonly SuppressionGuard $suppressionGuard,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function createPromise(
        Organization $organization,
        int $invoiceId,
        string|int|float $promisedAmount,
        string $promisedDate,
        ?string $notes,
        User $actor,
        ?Request $request = null,
    ): PaymentPromise {
        $normalizedAmount = MoneyMath::normalize($promisedAmount);

        if (MoneyMath::isZeroOrLess($normalizedAmount)) {
            throw new DomainException('Promised amount must be greater than zero.');
        }

        /** @var PaymentPromise $promise */
        $promise = DB::transaction(function () use (
            $organization,
            $invoiceId,
            $normalizedAmount,
            $promisedDate,
            $notes,
            $actor,
            $request,
        ): PaymentPromise {
            /** @var Invoice $invoice */
            $invoice = Invoice::query()
                ->where('organization_id', $organization->id)
                ->whereKey($invoiceId)
                ->lockForUpdate()
                ->firstOrFail();

            if ($invoice->status === InvoiceStatus::Draft || $invoice->status->isTerminal()) {
                throw new DomainException("Cannot record a promise on an invoice in '{$invoice->status->value}' status.");
            }

            if (MoneyMath::compare($normalizedAmount, $invoice->outstanding_amount) > 0) {
                throw new DomainException(
                    "Promised amount ({$normalizedAmount}) exceeds outstanding balance ({$invoice->outstanding_amount})."
                );
            }

            $existingActive = PaymentPromise::query()
                ->where('organization_id', $organization->id)
                ->where('invoice_id', $invoice->id)
                ->where('status', PaymentPromiseStatus::Active->value)
                ->exists();

            if ($existingActive) {
                throw new DomainException('This invoice already has an active payment promise. Resolve or cancel it first.');
            }

            $created = PaymentPromise::query()->create([
                'organization_id' => $organization->id,
                'customer_id' => $invoice->customer_id,
                'invoice_id' => $invoice->id,
                'promised_amount' => $normalizedAmount,
                'currency' => $invoice->currency,
                'promised_date' => $promisedDate,
                'status' => PaymentPromiseStatus::Active,
                'notes' => $notes,
                'recorded_by_user_id' => $actor->id,
            ]);

            $todayLocal = Carbon::now($organization->timezone)->startOfDay();
            $targetDate = Carbon::parse($promisedDate, $organization->timezone)->startOfDay();

            if ($targetDate->greaterThanOrEqualTo($todayLocal)) {
                $this->suppressionGuard->suppressOpenTasksForInvoice(
                    $organization->id,
                    $invoice->id,
                    'active_promise'
                );
            }

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'promise.created',
                entityType: 'payment_promise',
                entityId: $created->id,
                afterData: [
                    'invoice_id' => $invoice->id,
                    'promised_amount' => $created->promised_amount,
                    'promised_date' => $created->promised_date->toDateString(),
                ],
                userId: $actor->id,
                request: $request,
            );

            return $created;
        });

        return $promise;
    }

    public function updatePromiseStatus(
        Organization $organization,
        int $promiseId,
        PaymentPromiseStatus $nextStatus,
        ?string $notes,
        User $actor,
        ?Request $request = null,
    ): PaymentPromise {
        if ($nextStatus === PaymentPromiseStatus::Active) {
            throw new DomainException('Promises cannot be reverted back to active status.');
        }

        /** @var PaymentPromise $promise */
        $promise = PaymentPromise::query()
            ->where('organization_id', $organization->id)
            ->whereKey($promiseId)
            ->firstOrFail();

        if ($promise->status !== PaymentPromiseStatus::Active) {
            throw new DomainException("Promise is already in '{$promise->status->value}' status.");
        }

        $previous = $promise->status->value;
        $promise->status = $nextStatus;
        $promise->resolved_at = now();

        if ($notes !== null && trim($notes) !== '') {
            $promise->notes = $promise->notes !== null
                ? "{$promise->notes}\nResolution: {$notes}"
                : $notes;
        }

        $promise->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: "promise.{$nextStatus->value}",
            entityType: 'payment_promise',
            entityId: $promise->id,
            beforeData: ['status' => $previous],
            afterData: ['status' => $nextStatus->value],
            userId: $actor->id,
            request: $request,
        );

        return $promise;
    }

    public function openDispute(
        Organization $organization,
        int $invoiceId,
        DisputeReason $reasonCode,
        string $summary,
        User $actor,
        ?Request $request = null,
    ): Dispute {
        /** @var Dispute $dispute */
        $dispute = DB::transaction(function () use (
            $organization,
            $invoiceId,
            $reasonCode,
            $summary,
            $actor,
            $request,
        ): Dispute {
            /** @var Invoice $invoice */
            $invoice = Invoice::query()
                ->where('organization_id', $organization->id)
                ->whereKey($invoiceId)
                ->lockForUpdate()
                ->firstOrFail();

            if ($invoice->status === InvoiceStatus::Draft || $invoice->status->isTerminal()) {
                throw new DomainException("Cannot open a dispute on an invoice in '{$invoice->status->value}' status.");
            }

            $existingActive = Dispute::query()
                ->where('organization_id', $organization->id)
                ->where('invoice_id', $invoice->id)
                ->whereIn('status', DisputeStatus::activeValues())
                ->exists();

            if ($existingActive) {
                throw new DomainException('An active dispute already exists for this invoice.');
            }

            $created = Dispute::query()->create([
                'organization_id' => $organization->id,
                'customer_id' => $invoice->customer_id,
                'invoice_id' => $invoice->id,
                'reason_code' => $reasonCode,
                'summary' => $summary,
                'status' => DisputeStatus::Open,
                'opened_by_user_id' => $actor->id,
            ]);

            if ($invoice->status !== InvoiceStatus::Disputed) {
                $this->stateService->transition($invoice, InvoiceStatus::Disputed, $organization->timezone);
            }

            $this->suppressionGuard->suppressOpenTasksForInvoice(
                $organization->id,
                $invoice->id,
                'invoice_disputed'
            );

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'dispute.opened',
                entityType: 'dispute',
                entityId: $created->id,
                afterData: [
                    'invoice_id' => $invoice->id,
                    'reason_code' => $reasonCode->value,
                ],
                userId: $actor->id,
                request: $request,
            );

            return $created;
        });

        return $dispute;
    }

    public function resolveDispute(
        Organization $organization,
        int $disputeId,
        DisputeStatus $resolutionStatus,
        string $resolutionNotes,
        User $actor,
        ?Request $request = null,
    ): Dispute {
        if (! in_array($resolutionStatus, [DisputeStatus::Resolved, DisputeStatus::Dismissed], true)) {
            throw new DomainException('Disputes must be closed as either resolved or dismissed.');
        }

        /** @var Dispute $dispute */
        $dispute = DB::transaction(function () use (
            $organization,
            $disputeId,
            $resolutionStatus,
            $resolutionNotes,
            $actor,
            $request,
        ): Dispute {
            /** @var Dispute $record */
            $record = Dispute::query()
                ->where('organization_id', $organization->id)
                ->whereKey($disputeId)
                ->lockForUpdate()
                ->firstOrFail();

            if (! in_array($record->status->value, DisputeStatus::activeValues(), true)) {
                throw new DomainException("Dispute is already '{$record->status->value}'.");
            }

            $beforeStatus = $record->status->value;
            $record->status = $resolutionStatus;
            $record->resolution_notes = $resolutionNotes;
            $record->resolved_by_user_id = $actor->id;
            $record->resolved_at = now();
            $record->save();

            /** @var Invoice $invoice */
            $invoice = Invoice::query()
                ->where('organization_id', $organization->id)
                ->whereKey($record->invoice_id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($invoice->status === InvoiceStatus::Disputed) {
                $this->stateService->transition($invoice, InvoiceStatus::Open, $organization->timezone);
            }

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'dispute.resolved',
                entityType: 'dispute',
                entityId: $record->id,
                beforeData: ['status' => $beforeStatus],
                afterData: [
                    'status' => $resolutionStatus->value,
                    'invoice_status' => $invoice->status->value,
                ],
                userId: $actor->id,
                request: $request,
            );

            return $record;
        });

        return $dispute;
    }
}
