<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Models;

use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\ImportBatchStatus;
use App\Support\Tenancy\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $organization_id
 * @property int|null $uploaded_by_user_id
 * @property string $filename
 * @property string $storage_path
 * @property list<string>|null $detected_headers_json
 * @property array<string, string|null>|null $column_mapping_json
 * @property int $total_rows
 * @property int $imported_rows
 * @property int $skipped_rows
 * @property int $failed_rows
 * @property list<array<string, mixed>>|null $error_report_json
 * @property ImportBatchStatus $status
 * @property Carbon|null $committed_at
 * @property Carbon|null $reverted_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class ImportBatch extends Model
{
    use BelongsToOrganization;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'organization_id',
        'uploaded_by_user_id',
        'filename',
        'storage_path',
        'detected_headers_json',
        'column_mapping_json',
        'total_rows',
        'imported_rows',
        'skipped_rows',
        'failed_rows',
        'error_report_json',
        'status',
        'committed_at',
        'reverted_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'detected_headers_json' => 'array',
            'column_mapping_json' => 'array',
            'total_rows' => 'integer',
            'imported_rows' => 'integer',
            'skipped_rows' => 'integer',
            'failed_rows' => 'integer',
            'error_report_json' => 'array',
            'status' => ImportBatchStatus::class,
            'committed_at' => 'datetime',
            'reverted_at' => 'datetime',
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
    public function uploadedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by_user_id');
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }
}
