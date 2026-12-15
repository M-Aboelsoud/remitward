<?php

declare(strict_types=1);

namespace App\Domains\Billing\Models;

use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\SubscriptionStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property int $plan_id
 * @property SubscriptionStatus $status
 * @property string $billing_period
 * @property string $provider
 * @property string|null $external_subscription_id
 * @property Carbon|null $current_period_end
 * @property string|null $external_customer_id
 * @property bool $cancel_at_period_end
 * @property Carbon|null $grace_period_ends_at
 */
class Subscription extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'plan_id',
        'status',
        'billing_period',
        'provider',
        'external_subscription_id',
        'current_period_end',
        'external_customer_id',
        'cancel_at_period_end',
        'grace_period_ends_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => SubscriptionStatus::class,
            'current_period_end' => 'datetime',
            'cancel_at_period_end' => 'boolean',
            'grace_period_ends_at' => 'datetime',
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
     * @return BelongsTo<Plan, $this>
     */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
