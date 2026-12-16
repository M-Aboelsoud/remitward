<?php

declare(strict_types=1);

namespace App\Domains\Support\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $support_ticket_id
 * @property int|null $author_user_id
 * @property string $author_name
 * @property string $author_type
 * @property bool $is_internal_note
 * @property string $body
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class SupportTicketMessage extends Model
{
    /**
     * @var list<string>
     */
    protected $fillable = [
        'support_ticket_id',
        'author_user_id',
        'author_name',
        'author_type',
        'is_internal_note',
        'body',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_internal_note' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<SupportTicket, $this>
     */
    public function ticket(): BelongsTo
    {
        return $this->belongsTo(SupportTicket::class, 'support_ticket_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_user_id');
    }
}
