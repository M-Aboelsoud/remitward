<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum DisputeReason: string
{
    case PricingMismatch = 'pricing_mismatch';
    case MissingPo = 'missing_po';
    case ServiceQuality = 'service_quality';
    case AlreadyPaid = 'already_paid';
    case Other = 'other';
}
