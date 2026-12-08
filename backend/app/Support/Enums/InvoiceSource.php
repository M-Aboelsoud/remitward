<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum InvoiceSource: string
{
    case Manual = 'manual';
    case Csv = 'csv';
    case Sample = 'sample';
    case Api = 'api';
}
