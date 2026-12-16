<?php

declare(strict_types=1);

namespace App\Domains\Organizations\Models;

use App\Domains\Audit\Models\AuditLog;
use App\Domains\Billing\Models\OrganizationEntitlementOverride;
use App\Domains\Billing\Models\Subscription;
use App\Models\User;
use App\Support\Enums\OnboardingStep;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $name
 * @property string $slug
 * @property string|null $business_type
 * @property string|null $country
 * @property string $timezone
 * @property string $default_currency
 * @property OnboardingStep $onboarding_step
 * @property Carbon|null $onboarding_completed_at
 * @property bool $has_sample_data
 * @property string|null $sender_name
 * @property string|null $reply_to_email
 * @property string|null $logo_path
 * @property string|null $description
 * @property string|null $tax_id
 * @property string|null $payment_instructions
 * @property string|null $payment_link
 * @property int|null $deleted_by_user_id
 * @property Carbon|null $deleted_at
 * @property Carbon|null $suspended_at
 * @property string|null $suspended_reason
 */
class Organization extends Model
{
    use SoftDeletes;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'slug',
        'business_type',
        'country',
        'timezone',
        'default_currency',
        'onboarding_step',
        'onboarding_completed_at',
        'has_sample_data',
        'sender_name',
        'reply_to_email',
        'logo_path',
        'description',
        'tax_id',
        'payment_instructions',
        'payment_link',
        'deleted_by_user_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'onboarding_step' => OnboardingStep::class,
            'onboarding_completed_at' => 'datetime',
            'has_sample_data' => 'boolean',
            'suspended_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsToMany<User, $this, OrganizationMembership>
     */
    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'organization_user')
            ->using(OrganizationMembership::class)
            ->withPivot(['id', 'role', 'joined_at'])
            ->withTimestamps();
    }

    /**
     * @return HasMany<OrganizationInvitation, $this>
     */
    public function invitations(): HasMany
    {
        return $this->hasMany(OrganizationInvitation::class);
    }

    /**
     * @return HasOne<Subscription, $this>
     */
    public function activeSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)->latestOfMany();
    }

    /**
     * @return HasMany<OrganizationEntitlementOverride, $this>
     */
    public function entitlementOverrides(): HasMany
    {
        return $this->hasMany(OrganizationEntitlementOverride::class);
    }

    /**
     * @return HasMany<AuditLog, $this>
     */
    public function auditLogs(): HasMany
    {
        return $this->hasMany(AuditLog::class);
    }
}
