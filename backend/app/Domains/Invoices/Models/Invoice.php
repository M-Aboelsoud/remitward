<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Models;

use App\Domains\Customers\Models\Customer;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property int $customer_id
 * @property string $invoice_number
 * @property string|null $external_reference
 * @property Carbon $issue_date
 * @property Carbon $due_date
 * @property string $currency
 * @property string $total_amount
 * @property string $paid_amount
 * @property string $outstanding_amount
 * @property InvoiceStatus $status
 * @property Carbon|null $collections_paused_until
 * @property bool $is_sample
 * @property string|null $description
 * @property InvoiceSource $source
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property int|null $import_batch_id
 */
class Invoice extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'customer_id',
        'invoice_number',
        'external_reference',
        'issue_date',
        'due_date',
        'currency',
        'total_amount',
        'paid_amount',
        'outstanding_amount',
        'status',
        'collections_paused_until',
        'is_sample',
        'description',
        'source',
        'import_batch_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'issue_date' => 'date',
            'due_date' => 'date',
            'total_amount' => 'decimal:4',
            'paid_amount' => 'decimal:4',
            'outstanding_amount' => 'decimal:4',
            'status' => InvoiceStatus::class,
            'collections_paused_until' => 'datetime',
            'is_sample' => 'boolean',
            'source' => InvoiceSource::class,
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
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * Whole calendar days past due relative to the organization's local date.
     */
    public function daysOverdue(Carbon $asOfLocalDate): int
    {
        if (MoneyMath::isZeroOrLess($this->outstanding_amount)) {
            return 0;
        }

        if ($this->status === InvoiceStatus::Draft || $this->status->isTerminal()) {
            return 0;
        }

        $due = $this->due_date->copy()->startOfDay();
        $today = $asOfLocalDate->copy()->startOfDay();

        if ($due->greaterThanOrEqualTo($today)) {
            return 0;
        }

        return (int) round($due->diffInDays($today));
    }
}
