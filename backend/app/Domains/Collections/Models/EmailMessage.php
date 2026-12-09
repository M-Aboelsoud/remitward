<?php

declare(strict_types=1);

namespace App\Domains\Collections\Models;

use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\EmailDeliveryStatus;
use App\Support\Enums\EmailDirection;
use App\Support\Enums\ReplyClassification;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Unified outbound dispatch & inbound classified reply timeline per invoice.
 *
 * @property int $id
 * @property int $organization_id
 * @property int $customer_id
 * @property int $invoice_id
 * @property int|null $collection_task_id
 * @property EmailDirection $direction
 * @property string $provider
 * @property string|null $provider_message_id
 * @property string $from_email
 * @property string $to_email
 * @property string|null $reply_to_email
 * @property string $subject
 * @property string $body_text
 * @property EmailDeliveryStatus $status
 * @property int|null $sent_by_user_id
 * @property Carbon|null $sent_at
 * @property Carbon|null $delivered_at
 * @property Carbon|null $bounced_at
 * @property ReplyClassification|null $ai_classification
 * @property string|null $ai_confidence
 * @property string|null $ai_summary
 * @property array<string, mixed>|null $ai_extracted_json
 * @property array<string, mixed>|null $metadata_json
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class EmailMessage extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'customer_id',
        'invoice_id',
        'collection_task_id',
        'direction',
        'provider',
        'provider_message_id',
        'from_email',
        'to_email',
        'reply_to_email',
        'subject',
        'body_text',
        'status',
        'sent_by_user_id',
        'sent_at',
        'delivered_at',
        'bounced_at',
        'ai_classification',
        'ai_confidence',
        'ai_summary',
        'ai_extracted_json',
        'metadata_json',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'direction' => EmailDirection::class,
            'status' => EmailDeliveryStatus::class,
            'sent_at' => 'datetime',
            'delivered_at' => 'datetime',
            'bounced_at' => 'datetime',
            'ai_classification' => ReplyClassification::class,
            'ai_confidence' => 'decimal:3',
            'ai_extracted_json' => 'array',
            'metadata_json' => 'array',
        ];
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    /**
     * @return BelongsTo<Invoice, $this>
     */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    /**
     * @return BelongsTo<CollectionTask, $this>
     */
    public function collectionTask(): BelongsTo
    {
        return $this->belongsTo(CollectionTask::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function sentBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_user_id');
    }
}
