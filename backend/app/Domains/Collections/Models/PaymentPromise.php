<?php

declare(strict_types=1);

namespace App\Domains\Collections\Models;

use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property int $customer_id
 * @property int $invoice_id
 * @property string $promised_amount
 * @property string $currency
 * @property Carbon $promised_date
 * @property PaymentPromiseStatus $status
 * @property string|null $notes
 * @property int|null $recorded_by_user_id
 * @property Carbon|null $resolved_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class PaymentPromise extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'customer_id',
        'invoice_id',
        'promised_amount',
        'currency',
        'promised_date',
        'status',
        'notes',
        'recorded_by_user_id',
        'resolved_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'promised_amount' => 'decimal:4',
            'promised_date' => 'date',
            'status' => PaymentPromiseStatus::class,
            'resolved_at' => 'datetime',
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
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by_user_id');
    }
}
