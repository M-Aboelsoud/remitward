<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Services;

use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\InvoiceStatus;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Support\Carbon;

/**
 * Single authoritative state machine for invoice lifecycle transitions.
 * Controllers must route status mutations here rather than assigning status directly.
 */
final class InvoiceStateService
{
    public function canTransition(InvoiceStatus $from, InvoiceStatus $to): bool
    {
        if ($from === $to) {
            return true;
        }

        return match ($from) {
            InvoiceStatus::Draft => in_array($to, [
                InvoiceStatus::Open,
                InvoiceStatus::Overdue,
                InvoiceStatus::Cancelled,
            ], true),
            InvoiceStatus::Open => in_array($to, [
                InvoiceStatus::PartiallyPaid,
                InvoiceStatus::Paid,
                InvoiceStatus::Overdue,
                InvoiceStatus::Disputed,
                InvoiceStatus::Cancelled,
            ], true),
            InvoiceStatus::Overdue => in_array($to, [
                InvoiceStatus::PartiallyPaid,
                InvoiceStatus::Paid,
                InvoiceStatus::Disputed,
                InvoiceStatus::WrittenOff,
                InvoiceStatus::Cancelled,
            ], true),
            InvoiceStatus::PartiallyPaid => in_array($to, [
                InvoiceStatus::Paid,
                InvoiceStatus::Overdue,
                InvoiceStatus::Disputed,
                InvoiceStatus::WrittenOff,
            ], true),
            InvoiceStatus::Disputed => in_array($to, [
                InvoiceStatus::Open,
                InvoiceStatus::Overdue,
                InvoiceStatus::PartiallyPaid,
                InvoiceStatus::Paid,
                InvoiceStatus::Cancelled,
                InvoiceStatus::WrittenOff,
            ], true),
            InvoiceStatus::Paid,
            InvoiceStatus::Cancelled,
            InvoiceStatus::WrittenOff => false,
        };
    }

    /**
     * Calculate the deterministic active status for an invoice based on ledger balance and due date.
     */
    public function resolveBalanceDrivenStatus(
        Invoice $invoice,
        string $timezone,
        bool $preserveDisputed = true,
    ): InvoiceStatus {
        if (MoneyMath::isZeroOrLess($invoice->outstanding_amount)) {
            return InvoiceStatus::Paid;
        }

        if ($preserveDisputed && $invoice->status === InvoiceStatus::Disputed) {
            return InvoiceStatus::Disputed;
        }

        $todayLocal = Carbon::now($timezone)->startOfDay();
        $due = $invoice->due_date->copy()->startOfDay();

        if ($due->lessThan($todayLocal)) {
            return InvoiceStatus::Overdue;
        }

        if (MoneyMath::isPositive($invoice->paid_amount)) {
            return InvoiceStatus::PartiallyPaid;
        }

        return InvoiceStatus::Open;
    }

    /**
     * Execute a validated manual status transition (e.g., draft -> open, open -> disputed, overdue -> written_off).
     */
    public function transition(Invoice $invoice, InvoiceStatus $target, string $timezone): Invoice
    {
        if ($target === InvoiceStatus::Paid) {
            throw new DomainException('Invoices cannot be manually marked paid. Record a payment ledger entry instead.');
        }

        if ($target === InvoiceStatus::Cancelled && MoneyMath::isPositive($invoice->paid_amount)) {
            throw new DomainException('Cannot cancel an invoice with recorded payments. Reverse payments first.');
        }

        // If publishing a draft or resolving a dispute into open, compute exact balance/due-date state.
        $effectiveTarget = $target;

        if (($invoice->status === InvoiceStatus::Draft || $invoice->status === InvoiceStatus::Disputed)
            && $target === InvoiceStatus::Open
        ) {
            $effectiveTarget = $this->resolveBalanceDrivenStatus($invoice, $timezone, preserveDisputed: false);
        }

        if (! $this->canTransition($invoice->status, $effectiveTarget)) {
            throw new DomainException(
                "Illegal invoice status transition from '{$invoice->status->value}' to '{$effectiveTarget->value}'."
            );
        }

        $invoice->status = $effectiveTarget;
        $invoice->save();

        return $invoice;
    }

    /**
     * Promote past-due open and partially_paid invoices to overdue for the organization's local date.
     */
    public function syncOverdueStatuses(Organization $organization): int
    {
        $todayDate = Carbon::now($organization->timezone)->toDateString();

        return Invoice::query()
            ->where('organization_id', $organization->id)
            ->whereIn('status', [InvoiceStatus::Open->value, InvoiceStatus::PartiallyPaid->value])
            ->where('outstanding_amount', '>', '0.0000')
            ->whereDate('due_date', '<', $todayDate)
            ->update(['status' => InvoiceStatus::Overdue->value]);
    }
}
