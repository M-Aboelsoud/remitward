<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\Dispute;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\DisputeStatus;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Finance\MoneyMath;
use Illuminate\Support\Carbon;

/**
 * Single authoritative guardrail determining whether an invoice can receive a collection action.
 * Enforced both when scheduling tasks and again immediately before live email dispatch (PR #7).
 */
final class SuppressionGuard
{
    public function evaluate(
        Invoice $invoice,
        Carbon $asOfLocalDate,
        bool $forLiveDispatch = false,
    ): SuppressionDecision {
        if ($invoice->status === InvoiceStatus::Draft || $invoice->status->isTerminal()) {
            return SuppressionDecision::block(
                'invoice_not_collectible',
                "Invoice status '{$invoice->status->value}' is excluded from collections."
            );
        }

        if (MoneyMath::isZeroOrLess($invoice->outstanding_amount)) {
            return SuppressionDecision::block(
                'invoice_paid',
                'Invoice has zero outstanding balance.'
            );
        }

        if ($invoice->status === InvoiceStatus::Disputed) {
            return SuppressionDecision::block(
                'invoice_disputed',
                'Invoice is currently flagged as disputed.'
            );
        }

        $hasActiveDispute = Dispute::query()
            ->where('organization_id', $invoice->organization_id)
            ->where('invoice_id', $invoice->id)
            ->whereIn('status', DisputeStatus::activeValues())
            ->exists();

        if ($hasActiveDispute) {
            return SuppressionDecision::block(
                'invoice_disputed',
                'An active dispute is open on this invoice.'
            );
        }

        $customer = $invoice->relationLoaded('customer')
            ? $invoice->customer
            : Customer::query()
                ->where('organization_id', $invoice->organization_id)
                ->find($invoice->customer_id);

        if (! $customer instanceof Customer) {
            return SuppressionDecision::block(
                'customer_unavailable',
                'Associated customer account is archived or missing.'
            );
        }

        if ($customer->collections_paused) {
            return SuppressionDecision::block(
                'customer_paused',
                'Collections are paused for this customer account.'
            );
        }

        if ($invoice->collections_paused_until !== null && $invoice->collections_paused_until->isFuture()) {
            return SuppressionDecision::block(
                'invoice_paused',
                'Collections are temporarily paused on this invoice.'
            );
        }

        $hasActivePromise = PaymentPromise::query()
            ->where('organization_id', $invoice->organization_id)
            ->where('invoice_id', $invoice->id)
            ->where('status', PaymentPromiseStatus::Active->value)
            ->whereDate('promised_date', '>=', $asOfLocalDate->toDateString())
            ->exists();

        if ($hasActivePromise) {
            return SuppressionDecision::block(
                'active_promise',
                'An active payment promise covers this invoice.'
            );
        }

        if ($customer->email === null || trim($customer->email) === '') {
            return SuppressionDecision::block(
                'missing_customer_email',
                'Customer has no billing email address configured.'
            );
        }

        if ($forLiveDispatch && ($invoice->is_sample || $customer->is_sample)) {
            return SuppressionDecision::block(
                'sample_data_blocked',
                'Sample sandbox records are hard-blocked from live email dispatch.'
            );
        }

        return SuppressionDecision::allow();
    }

    /**
     * Immediately suppress any open collection tasks for a specific invoice.
     */
    public function suppressOpenTasksForInvoice(int $organizationId, int $invoiceId, string $reasonCode): int
    {
        return CollectionTask::query()
            ->where('organization_id', $organizationId)
            ->where('invoice_id', $invoiceId)
            ->whereIn('status', CollectionTaskStatus::openQueueValues())
            ->update([
                'status' => CollectionTaskStatus::Suppressed->value,
                'suppression_reason' => $reasonCode,
            ]);
    }

    /**
     * Immediately suppress any open collection tasks for a paused customer.
     */
    public function suppressOpenTasksForCustomer(int $organizationId, int $customerId, string $reasonCode): int
    {
        return CollectionTask::query()
            ->where('organization_id', $organizationId)
            ->where('customer_id', $customerId)
            ->whereIn('status', CollectionTaskStatus::openQueueValues())
            ->update([
                'status' => CollectionTaskStatus::Suppressed->value,
                'suppression_reason' => $reasonCode,
            ]);
    }
}
