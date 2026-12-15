<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Models;

use App\Domains\Customers\Models\Customer;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\PaymentEntryType;
use App\Support\Enums\PaymentSource;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;
use LogicException;

/**
 * Append-only financial payment ledger entry.
 * Mistakes are corrected exclusively via explicit reversal entries, never by mutating history.
 *
 * @property int $id
 * @property int $organization_id
 * @property int $customer_id
 * @property int $invoice_id
 * @property PaymentEntryType $entry_type
 * @property int|null $reversed_payment_id
 * @property string $amount
 * @property string $currency
 * @property Carbon $payment_date
 * @property string|null $reference
 * @property PaymentSource $source
 * @property int|null $recorded_by_user_id
 * @property string|null $notes
 * @property Carbon $created_at
 * @property bool $is_sample
 * @property string|null $receipt_path
 * @property string|null $receipt_original_name
 * @property string|null $receipt_mime_type
 */
class Payment extends Model
{
    use BelongsToOrganization;

    public const UPDATED_AT = null;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'customer_id',
        'invoice_id',
        'entry_type',
        'reversed_payment_id',
        'amount',
        'currency',
        'payment_date',
        'reference',
        'source',
        'recorded_by_user_id',
        'notes',
        'is_sample',
        'receipt_path',
        'receipt_original_name',
        'receipt_mime_type',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'entry_type' => PaymentEntryType::class,
            'amount' => 'decimal:4',
            'payment_date' => 'date',
            'source' => PaymentSource::class,
            'created_at' => 'datetime',
            'is_sample' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::updating(static function (): never {
            throw new LogicException('Payment ledger entries are immutable. Record a reversal entry instead.');
        });

        static::deleting(static function (self $payment): void {
            if (! $payment->is_sample) {
                throw new LogicException('Payment ledger entries are immutable and cannot be deleted.');
            }
        });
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
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }

    /**
     * @return BelongsTo<Payment, $this>
     */
    public function reversedPayment(): BelongsTo
    {
        return $this->belongsTo(self::class, 'reversed_payment_id');
    }

    /**
     * @return HasOne<Payment, $this>
     */
    public function reversal(): HasOne
    {
        return $this->hasOne(self::class, 'reversed_payment_id');
    }
}
