<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum CollectionTone: string
{
    case Friendly = 'friendly';
    case Professional = 'professional';
    case Firm = 'firm';
    case Escalation = 'escalation';
}
