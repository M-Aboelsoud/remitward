<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum InvoiceStatus: string
{
    case Draft = 'draft';
    case Open = 'open';
    case PartiallyPaid = 'partially_paid';
    case Paid = 'paid';
    case Overdue = 'overdue';
    case Disputed = 'disputed';
    case Cancelled = 'cancelled';
    case WrittenOff = 'written_off';

    public function isTerminal(): bool
    {
        return in_array($this, [
            self::Paid,
            self::Cancelled,
            self::WrittenOff,
        ], true);
    }

    /**
     * Statuses that count toward an organization's active invoice plan quota.
     *
     * @return list<string>
     */
    public static function activeQuotaValues(): array
    {
        return [
            self::Draft->value,
            self::Open->value,
            self::PartiallyPaid->value,
            self::Overdue->value,
            self::Disputed->value,
        ];
    }

    /**
     * Statuses representing unpaid open receivables included in aging & totals.
     *
     * @return list<string>
     */
    public static function unpaidReceivableValues(): array
    {
        return [
            self::Open->value,
            self::PartiallyPaid->value,
            self::Overdue->value,
            self::Disputed->value,
        ];
    }
}
