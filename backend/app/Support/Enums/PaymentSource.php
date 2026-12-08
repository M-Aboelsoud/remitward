<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum PaymentSource: string
{
    case Manual = 'manual';
    case Csv = 'csv';
    case BankMatch = 'bank_match';
}
