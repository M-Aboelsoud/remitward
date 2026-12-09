<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum EmailDeliveryStatus: string
{
    case Queued = 'queued';
    case Sent = 'sent';
    case Delivered = 'delivered';
    case Bounced = 'bounced';
    case Complained = 'complained';
    case Failed = 'failed';
    case Received = 'received';
}
