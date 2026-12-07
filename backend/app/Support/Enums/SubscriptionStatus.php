<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum SubscriptionStatus: string
{
    case Trialing = 'trialing';
    case Active = 'active';
    case PastDue = 'past_due';
    case Cancelled = 'cancelled';
    case CustomManual = 'custom_manual';
}
