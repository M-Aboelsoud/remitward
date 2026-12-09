<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum PaymentPromiseStatus: string
{
    case Active = 'active';
    case Kept = 'kept';
    case Broken = 'broken';
    case Cancelled = 'cancelled';
}
