<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum ImportBatchStatus: string
{
    case Pending = 'pending';
    case Previewed = 'previewed';
    case Processing = 'processing';
    case Completed = 'completed';
    case Failed = 'failed';
    case Reverted = 'reverted';
}
