<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum PaymentEntryType: string
{
    case Payment = 'payment';
    case Reversal = 'reversal';
    case Adjustment = 'adjustment';
}
