<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum DisputeStatus: string
{
    case Open = 'open';
    case UnderReview = 'under_review';
    case Resolved = 'resolved';
    case Dismissed = 'dismissed';

    /**
     * @return list<string>
     */
    public static function activeValues(): array
    {
        return [
            self::Open->value,
            self::UnderReview->value,
        ];
    }
}
