<?php

declare(strict_types=1);

namespace App\Domains\Collections\Models;

use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\CollectionTone;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property string $name
 * @property int $trigger_days_offset
 * @property CollectionTone $tone
 * @property string $channel
 * @property bool $requires_approval
 * @property bool $is_active
 * @property int $sort_order
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class CollectionRule extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'name',
        'trigger_days_offset',
        'tone',
        'channel',
        'requires_approval',
        'is_active',
        'sort_order',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'trigger_days_offset' => 'integer',
            'tone' => CollectionTone::class,
            'requires_approval' => 'boolean',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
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
     * @return HasMany<CollectionTask, $this>
     */
    public function tasks(): HasMany
    {
        return $this->hasMany(CollectionTask::class);
    }
}
