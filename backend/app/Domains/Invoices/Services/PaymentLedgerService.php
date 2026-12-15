<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Collections\Services\SuppressionGuard;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentEntryType;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Enums\PaymentSource;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Append-only payment ledger engine.
 * Every financial balance mutation acquires a row-level lock on the parent invoice
 * and recalculates paid_amount and outstanding_amount deterministically from ledger entries.
 */
final class PaymentLedgerService
{
    public function __construct(
        private readonly InvoiceStateService $stateService,
        private readonly AuditLogger $auditLogger,
        private readonly SuppressionGuard $suppressionGuard,
    ) {}

    public function recordPayment(
        Organization $organization,
        int $invoiceId,
        string|int|float $amount,
        string $paymentDate,
        ?string $reference,
        ?string $notes,
        PaymentSource $source,
        User $actor,
        ?Request $request = null,
        ?string $receiptPath = null,
        ?string $receiptOriginalName = null,
        ?string $receiptMimeType = null,
    ): Payment {
        $normalizedAmount = MoneyMath::normalize($amount);

        if (MoneyMath::isZeroOrLess($normalizedAmount)) {
            throw new DomainException('Payment amount must be greater than zero.');
        }

        /** @var Payment $payment */
        $payment = DB::transaction(function () use (
            $organization,
            $invoiceId,
            $normalizedAmount,
            $paymentDate,
            $reference,
            $notes,
            $source,
            $actor,
            $request,
            $receiptPath,
            $receiptOriginalName,
            $receiptMimeType,
        ): Payment {
            /** @var Invoice $invoice */
            $invoice = Invoice::query()
                ->where('organization_id', $organization->id)
                ->whereKey($invoiceId)
                ->lockForUpdate()
                ->firstOrFail();

            if ($invoice->status === InvoiceStatus::Draft || $invoice->status->isTerminal()) {
                throw new DomainException("Cannot record a payment on an invoice in '{$invoice->status->value}' status.");
            }

            if (MoneyMath::compare($normalizedAmount, $invoice->outstanding_amount) > 0) {
                throw new DomainException(
                    "Payment ({$normalizedAmount}) exceeds outstanding balance ({$invoice->outstanding_amount})."
                );
            }

            $before = [
                'paid_amount' => $invoice->paid_amount,
                'outstanding_amount' => $invoice->outstanding_amount,
                'status' => $invoice->status->value,
            ];

            $entry = Payment::query()->create([
                'organization_id' => $organization->id,
                'customer_id' => $invoice->customer_id,
                'invoice_id' => $invoice->id,
                'entry_type' => PaymentEntryType::Payment,
                'amount' => $normalizedAmount,
                'currency' => $invoice->currency,
                'payment_date' => $paymentDate,
                'reference' => $reference,
                'source' => $source,
                'recorded_by_user_id' => $actor->id,
                'notes' => $notes,
                'receipt_path' => $receiptPath,
                'receipt_original_name' => $receiptOriginalName,
                'receipt_mime_type' => $receiptMimeType,
            ]);

            $this->recalculateInvoiceFromLedger($invoice, $organization->timezone);

            if ($invoice->status === InvoiceStatus::Paid) {
                $this->suppressionGuard->suppressOpenTasksForInvoice(
                    $organization->id,
                    $invoice->id,
                    'invoice_paid'
                );

                PaymentPromise::query()
                    ->where('organization_id', $organization->id)
                    ->where('invoice_id', $invoice->id)
                    ->where('status', PaymentPromiseStatus::Active->value)
                    ->update([
                        'status' => PaymentPromiseStatus::Kept->value,
                        'resolved_at' => now(),
                    ]);
            }

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'payment.recorded',
                entityType: 'invoice',
                entityId: $invoice->id,
                beforeData: $before,
                afterData: [
                    'payment_id' => $entry->id,
                    'amount' => $entry->amount,
                    'paid_amount' => $invoice->paid_amount,
                    'outstanding_amount' => $invoice->outstanding_amount,
                    'status' => $invoice->status->value,
                ],
                userId: $actor->id,
                request: $request,
            );

            return $entry;
        });

        return $payment;
    }

    public function reversePayment(
        Organization $organization,
        int $paymentId,
        string $reason,
        User $actor,
        ?Request $request = null,
    ): Payment {
        /** @var Payment $reversal */
        $reversal = DB::transaction(function () use ($organization, $paymentId, $reason, $actor, $request): Payment {
            /** @var Payment $original */
            $original = Payment::query()
                ->where('organization_id', $organization->id)
                ->whereKey($paymentId)
                ->firstOrFail();

            /** @var Invoice $invoice */
            $invoice = Invoice::query()
                ->where('organization_id', $organization->id)
                ->whereKey($original->invoice_id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($original->entry_type !== PaymentEntryType::Payment) {
                throw new DomainException('Only original payment entries can be reversed.');
            }

            $alreadyReversed = Payment::query()
                ->where('organization_id', $organization->id)
                ->where('reversed_payment_id', $original->id)
                ->exists();

            if ($alreadyReversed) {
                throw new DomainException('This payment entry has already been reversed.');
            }

            $before = [
                'paid_amount' => $invoice->paid_amount,
                'outstanding_amount' => $invoice->outstanding_amount,
                'status' => $invoice->status->value,
            ];

            $entry = Payment::query()->create([
                'organization_id' => $organization->id,
                'customer_id' => $original->customer_id,
                'invoice_id' => $original->invoice_id,
                'entry_type' => PaymentEntryType::Reversal,
                'reversed_payment_id' => $original->id,
                'amount' => MoneyMath::negate($original->amount),
                'currency' => $original->currency,
                'payment_date' => now($organization->timezone)->toDateString(),
                'reference' => $original->reference !== null ? "REV-{$original->reference}" : "REV-{$original->id}",
                'source' => PaymentSource::Manual,
                'recorded_by_user_id' => $actor->id,
                'notes' => $reason,
            ]);

            $this->recalculateInvoiceFromLedger($invoice, $organization->timezone);

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'payment.reversed',
                entityType: 'invoice',
                entityId: $invoice->id,
                beforeData: $before,
                afterData: [
                    'reversal_payment_id' => $entry->id,
                    'reversed_payment_id' => $original->id,
                    'amount' => $entry->amount,
                    'reason' => $reason,
                    'paid_amount' => $invoice->paid_amount,
                    'outstanding_amount' => $invoice->outstanding_amount,
                    'status' => $invoice->status->value,
                ],
                userId: $actor->id,
                request: $request,
            );

            return $entry;
        });

        return $reversal;
    }

    private function recalculateInvoiceFromLedger(Invoice $invoice, string $timezone): void
    {
        $entries = Payment::query()
            ->where('organization_id', $invoice->organization_id)
            ->where('invoice_id', $invoice->id)
            ->orderBy('id')
            ->get(['amount']);

        $paidTotal = '0.0000';

        foreach ($entries as $entry) {
            $paidTotal = MoneyMath::add($paidTotal, $entry->amount);
        }

        if (MoneyMath::compare($paidTotal, '0') < 0) {
            $paidTotal = '0.0000';
        }

        $outstanding = MoneyMath::sub($invoice->total_amount, $paidTotal);

        if (MoneyMath::compare($outstanding, '0') < 0) {
            $outstanding = '0.0000';
        }

        $invoice->paid_amount = $paidTotal;
        $invoice->outstanding_amount = $outstanding;
        $invoice->status = $this->stateService->resolveBalanceDrivenStatus($invoice, $timezone);
        $invoice->save();
    }
}
