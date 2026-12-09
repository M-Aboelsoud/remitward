<?php

declare(strict_types=1);

namespace App\Domains\Ai\Models;

use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\AiEventStatus;
use App\Support\Enums\AiEventType;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Immutable AI usage, token, and credit ledger for cost governance and plan quota enforcement.
 *
 * @property int $id
 * @property int $organization_id
 * @property int|null $collection_task_id
 * @property int|null $invoice_id
 * @property int|null $user_id
 * @property AiEventType $event_type
 * @property string $provider
 * @property string $model
 * @property int $prompt_tokens
 * @property int $completion_tokens
 * @property string $estimated_cost_usd
 * @property int $credits_used
 * @property AiEventStatus $status
 * @property array<string, mixed>|null $output_json
 * @property string|null $error_message
 * @property Carbon $created_at
 */
class AiEvent extends Model
{
    use BelongsToOrganization;

    public const UPDATED_AT = null;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'collection_task_id',
        'invoice_id',
        'user_id',
        'event_type',
        'provider',
        'model',
        'prompt_tokens',
        'completion_tokens',
        'estimated_cost_usd',
        'credits_used',
        'status',
        'output_json',
        'error_message',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'event_type' => AiEventType::class,
            'prompt_tokens' => 'integer',
            'completion_tokens' => 'integer',
            'estimated_cost_usd' => 'decimal:6',
            'credits_used' => 'integer',
            'status' => AiEventStatus::class,
            'output_json' => 'array',
            'created_at' => 'datetime',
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
     * @return BelongsTo<CollectionTask, $this>
     */
    public function collectionTask(): BelongsTo
    {
        return $this->belongsTo(CollectionTask::class);
    }

    /**
     * @return BelongsTo<Invoice, $this>
     */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
