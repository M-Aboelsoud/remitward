<?php

declare(strict_types=1);

namespace App\Domains\Support\Models;

use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $ticket_number
 * @property int|null $organization_id
 * @property int|null $user_id
 * @property string $requester_name
 * @property string $requester_email
 * @property string $source
 * @property string $category
 * @property string $priority
 * @property string $status
 * @property string $subject
 * @property string|null $page_url
 * @property int|null $assigned_admin_id
 * @property Carbon|null $resolved_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class SupportTicket extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'ticket_number',
        'organization_id',
        'user_id',
        'requester_name',
        'requester_email',
        'source',
        'category',
        'priority',
        'status',
        'subject',
        'page_url',
        'assigned_admin_id',
        'resolved_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'resolved_at' => 'datetime',
        ];
    }

    public static function generateTicketNumber(): string
    {
        $prefix = 'TKT-'.now()->format('Y').'-';
        $next = (self::query()->max('id') ?? 0) + 1;
        $candidate = $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);

        while (self::query()->where('ticket_number', $candidate)->exists()) {
            $next++;
            $candidate = $prefix.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
        }

        return $candidate;
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class)->withTrashed();
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function assignedAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_admin_id');
    }

    /**
     * @return HasMany<SupportTicketMessage, $this>
     */
    public function messages(): HasMany
    {
        return $this->hasMany(SupportTicketMessage::class)->orderBy('id');
    }
}
