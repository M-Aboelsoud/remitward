<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum EmailDirection: string
{
    case Outbound = 'outbound';
    case Inbound = 'inbound';
}
