<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum AiEventType: string
{
    case DraftGeneration = 'draft_generation';
    case ReplyClassification = 'reply_classification';
}
