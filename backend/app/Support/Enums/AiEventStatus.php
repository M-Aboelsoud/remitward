<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum AiEventStatus: string
{
    case Succeeded = 'succeeded';
    case Fallback = 'fallback';
    case Failed = 'failed';
}
