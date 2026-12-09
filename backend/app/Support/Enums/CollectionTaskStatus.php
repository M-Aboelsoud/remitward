<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum CollectionTaskStatus: string
{
    case PendingDraft = 'pending_draft';
    case PendingApproval = 'pending_approval';
    case Approved = 'approved';
    case Sent = 'sent';
    case Skipped = 'skipped';
    case Suppressed = 'suppressed';
    case Failed = 'failed';

    /**
     * Active unacted queue statuses that can be auto-suppressed if invoice state changes.
     *
     * @return list<string>
     */
    public static function openQueueValues(): array
    {
        return [
            self::PendingDraft->value,
            self::PendingApproval->value,
            self::Approved->value,
        ];
    }
}
