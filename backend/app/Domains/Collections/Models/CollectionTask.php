<?php

declare(strict_types=1);

namespace App\Domains\Collections\Models;

use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\CollectionTone;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property int $customer_id
 * @property int $invoice_id
 * @property int|null $collection_rule_id
 * @property int $trigger_days_offset
 * @property CollectionTone $tone
 * @property Carbon $scheduled_for
 * @property CollectionTaskStatus $status
 * @property string|null $suppression_reason
 * @property string|null $draft_subject
 * @property string|null $draft_body
 * @property array<string, mixed>|null $ai_context_json
 * @property int|null $approved_by_user_id
 * @property Carbon|null $approved_at
 * @property Carbon|null $sent_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class CollectionTask extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'customer_id',
        'invoice_id',
        'collection_rule_id',
        'trigger_days_offset',
        'tone',
        'scheduled_for',
        'status',
        'suppression_reason',
        'draft_subject',
        'draft_body',
        'ai_context_json',
        'approved_by_user_id',
        'approved_at',
        'sent_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'trigger_days_offset' => 'integer',
            'tone' => CollectionTone::class,
            'scheduled_for' => 'date',
            'status' => CollectionTaskStatus::class,
            'ai_context_json' => 'array',
            'approved_at' => 'datetime',
            'sent_at' => 'datetime',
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
     * @return BelongsTo<CollectionRule, $this>
     */
    public function rule(): BelongsTo
    {
        return $this->belongsTo(CollectionRule::class, 'collection_rule_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_user_id');
    }
}
