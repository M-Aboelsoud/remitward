<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum AuditActorType: string
{
    case User = 'user';
    case System = 'system';
    case Ai = 'ai';
}
