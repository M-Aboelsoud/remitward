<?php

declare(strict_types=1);

namespace App\Domains\Admin\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int|null $admin_user_id
 * @property string $action
 * @property string $target_type
 * @property int|null $target_id
 * @property string|null $reason
 * @property array<string, mixed>|null $metadata_json
 * @property string|null $ip_address
 * @property Carbon $created_at
 */
class PlatformAuditLog extends Model
{
    public const UPDATED_AT = null;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'admin_user_id',
        'action',
        'target_type',
        'target_id',
        'reason',
        'metadata_json',
        'ip_address',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'metadata_json' => 'array',
            'created_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function admin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'admin_user_id');
    }
}
