<?php

declare(strict_types=1);

namespace App\Domains\Billing\Models;

use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property string $feature_key
 * @property array<string, mixed> $value_json
 * @property string|null $reason
 * @property Carbon|null $expires_at
 * @property int|null $created_by_user_id
 */
class OrganizationEntitlementOverride extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'feature_key',
        'value_json',
        'reason',
        'expires_at',
        'created_by_user_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'value_json' => 'array',
            'expires_at' => 'datetime',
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
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function isActive(): bool
    {
        return $this->expires_at === null || $this->expires_at->isFuture();
    }
}
