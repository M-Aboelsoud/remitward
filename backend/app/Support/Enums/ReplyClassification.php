<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum ReplyClassification: string
{
    case PromiseToPay = 'promise_to_pay';
    case Dispute = 'dispute';
    case AlreadyPaid = 'already_paid';
    case RequestInvoiceCopy = 'request_invoice_copy';
    case OutOfOffice = 'out_of_office';
    case Other = 'other';
}
