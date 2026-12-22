<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\ImportBatch;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\ImportBatchStatus;
use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use SimpleXMLElement;
use Throwable;
use ZipArchive;

final class CsvImportService
{
    public const int MAX_ROWS_PER_BATCH = 2000;

    private const int INSERT_CHUNK_SIZE = 250;

    /**
     * Canonical target fields supported by the column mapper.
     *
     * @var array<string, list<string>>
     */
    private const array HEADER_SYNONYMS = [
        'invoice_number' => [
            'invoice_number',
            'invoice_no',
            'invoice #',
            'invoice_id',
            'invoice',
            'inv_no',
            'inv_number',
            'inv #',
            'inv',
            'bill_no',
            'document_number',
            'doc_no',
            'number',
            'no',
        ],
        'customer_name' => [
            'customer_name',
            'customer',
            'company_name',
            'company',
            'client',
            'client_name',
            'account',
            'account_name',
            'organization',
            'debtor',
            'bill_to',
            'billed_to',
            'payer',
            'name',
        ],
        'customer_email' => [
            'customer_email',
            'email',
            'billing_email',
            'contact_email',
            'client_email',
            'e_mail',
            'mail',
            'ap_email',
            'accounts_payable_email',
            'recipient_email',
        ],
        'issue_date' => [
            'issue_date',
            'invoice_date',
            'date',
            'issued_at',
            'issued',
            'created_date',
            'bill_date',
            'doc_date',
        ],
        'due_date' => [
            'due_date',
            'due',
            'payment_due',
            'payment_due_date',
            'maturity_date',
            'pay_by',
            'deadline',
        ],
        'total_amount' => [
            'total_amount',
            'amount',
            'total',
            'balance',
            'balance_due',
            'amount_due',
            'open_balance',
            'outstanding',
            'invoice_amount',
            'grand_total',
            'sum',
            'price',
            'value',
        ],
        'currency' => ['currency', 'curr', 'ccy', 'currency_code'],
        'external_reference' => ['external_reference', 'po_number', 'po', 'po #', 'purchase_order', 'reference', 'ref', 'ref #', 'order_number'],
        'description' => ['description', 'memo', 'notes', 'line_summary', 'summary', 'item', 'items', 'service', 'details'],
    ];

    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * Store uploaded CSV or Excel (.xlsx) privately, inspect headers + sample rows, and suggest mappings.
     *
     * @return array{batch: ImportBatch, headers: list<string>, sample_rows: list<array<string, string>>, suggested_mapping: array<string, string|null>}
     */
    public function upload(Organization $organization, UploadedFile $file, User $actor): array
    {
        $filename = $file->getClientOriginalName();
        $storedName = Str::uuid()->toString().'.csv';
        $relativePath = "imports/org_{$organization->id}/{$storedName}";

        $content = $file->get();
        $isXlsx = strtolower($file->getClientOriginalExtension()) === 'xlsx'
            || str_starts_with($content, "PK\x03\x04");

        if ($isXlsx) {
            $parsed = $this->readXlsxContent($content);
            Storage::disk('local')->put($relativePath, $this->serializeNormalizedCsv($parsed['headers'], $parsed['rows']));
        } else {
            Storage::disk('local')->put($relativePath, $content);
            $parsed = $this->readCsv($relativePath);
        }

        if ($parsed['headers'] === []) {
            Storage::disk('local')->delete($relativePath);
            throw new DomainException('The uploaded spreadsheet does not contain a readable header row.');
        }

        if (count($parsed['rows']) === 0) {
            Storage::disk('local')->delete($relativePath);
            throw new DomainException('The uploaded spreadsheet contains headers but zero data rows.');
        }

        if (count($parsed['rows']) > self::MAX_ROWS_PER_BATCH) {
            Storage::disk('local')->delete($relativePath);
            throw new DomainException('Spreadsheet exceeds maximum of '.self::MAX_ROWS_PER_BATCH.' rows per batch.');
        }

        $suggestedMapping = $this->suggestMapping($parsed['headers']);

        $batch = ImportBatch::query()->create([
            'organization_id' => $organization->id,
            'uploaded_by_user_id' => $actor->id,
            'filename' => Str::limit($filename, 240, ''),
            'storage_path' => $relativePath,
            'detected_headers_json' => $parsed['headers'],
            'column_mapping_json' => $suggestedMapping,
            'total_rows' => count($parsed['rows']),
            'status' => ImportBatchStatus::Pending,
        ]);

        return [
            'batch' => $batch,
            'headers' => $parsed['headers'],
            'sample_rows' => array_slice($parsed['rows'], 0, 5),
            'suggested_mapping' => $suggestedMapping,
        ];
    }

    /**
     * Dry-run validate every row under the supplied column mapping without writing invoices.
     *
     * @param  array<string, string|null>  $mapping
     * @return array{
     *   batch: ImportBatch,
     *   summary: array{total_rows: int, valid_rows: int, skipped_rows: int, failed_rows: int, active_quota_remaining: int, exceeds_quota: bool},
     *   preview_rows: list<array<string, mixed>>,
     *   errors: list<array<string, mixed>>
     * }
     */
    public function preview(Organization $organization, ImportBatch $batch, array $mapping): array
    {
        if (! in_array($batch->status, [ImportBatchStatus::Pending, ImportBatchStatus::Previewed], true)) {
            throw new DomainException("Batch in '{$batch->status->value}' status cannot be previewed.");
        }

        $evaluation = $this->evaluateBatch($organization, $batch, $mapping);

        $batch->column_mapping_json = $mapping;
        $batch->total_rows = $evaluation['total_rows'];
        $batch->imported_rows = count($evaluation['valid_rows']);
        $batch->skipped_rows = count($evaluation['skipped_rows']);
        $batch->failed_rows = count($evaluation['failed_rows']);
        $batch->error_report_json = array_slice($evaluation['issues'], 0, 200);
        $batch->status = ImportBatchStatus::Previewed;
        $batch->save();

        return [
            'batch' => $batch,
            'summary' => [
                'total_rows' => $evaluation['total_rows'],
                'valid_rows' => count($evaluation['valid_rows']),
                'skipped_rows' => count($evaluation['skipped_rows']),
                'failed_rows' => count($evaluation['failed_rows']),
                'active_quota_remaining' => $evaluation['quota_remaining'],
                'exceeds_quota' => count($evaluation['valid_rows']) > $evaluation['quota_remaining'],
            ],
            'preview_rows' => array_slice($evaluation['valid_rows'], 0, 25),
            'errors' => array_slice($evaluation['issues'], 0, 100),
        ];
    }

    /**
     * Atomically commit all valid rows from a previewed batch into customers & invoices.
     */
    public function commit(
        Organization $organization,
        ImportBatch $batch,
        User $actor,
        ?Request $request = null,
    ): ImportBatch {
        if ($batch->status !== ImportBatchStatus::Previewed) {
            throw new DomainException('Import batch must be previewed before committing.');
        }

        $mapping = $batch->column_mapping_json ?? [];
        $evaluation = $this->evaluateBatch($organization, $batch, $mapping);
        $validRows = $evaluation['valid_rows'];

        if ($validRows === []) {
            throw new DomainException('No valid invoice rows are available to import from this batch.');
        }

        if (count($validRows) > $evaluation['quota_remaining']) {
            throw new DomainException(
                'Importing '.count($validRows)." invoice(s) exceeds your remaining active invoice quota ({$evaluation['quota_remaining']})."
            );
        }

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        DB::transaction(function () use (
            $organization,
            $batch,
            $validRows,
            $evaluation,
            $todayLocal,
            $actor,
            $request,
        ): void {
            /** @var array<string, Customer> $customerCache */
            $customerCache = [];

            $existingCustomers = Customer::query()
                ->where('organization_id', $organization->id)
                ->where('is_sample', false)
                ->get();

            foreach ($existingCustomers as $existing) {
                $customerCache[strtolower(trim($existing->company_name))] = $existing;
            }

            $now = now();
            $invoiceRowsToInsert = [];

            foreach ($validRows as $row) {
                $companyKey = strtolower($row['customer_name']);

                if (! isset($customerCache[$companyKey])) {
                    $customerCache[$companyKey] = Customer::query()->create([
                        'organization_id' => $organization->id,
                        'import_batch_id' => $batch->id,
                        'company_name' => $row['customer_name'],
                        'email' => $row['customer_email'],
                        'currency' => $row['currency'],
                        'payment_terms_days' => 30,
                        'is_sample' => false,
                    ]);
                }

                $customer = $customerCache[$companyKey];
                $dueDate = Carbon::parse($row['due_date'])->startOfDay();
                $status = $dueDate->lessThan($todayLocal) ? InvoiceStatus::Overdue : InvoiceStatus::Open;

                $invoiceRowsToInsert[] = [
                    'organization_id' => $organization->id,
                    'customer_id' => $customer->id,
                    'import_batch_id' => $batch->id,
                    'invoice_number' => $row['invoice_number'],
                    'external_reference' => $row['external_reference'],
                    'issue_date' => $row['issue_date'],
                    'due_date' => $row['due_date'],
                    'currency' => $row['currency'],
                    'total_amount' => $row['total_amount'],
                    'paid_amount' => '0.0000',
                    'outstanding_amount' => $row['total_amount'],
                    'status' => $status->value,
                    'is_sample' => false,
                    'description' => $row['description'],
                    'source' => InvoiceSource::Csv->value,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            foreach (array_chunk($invoiceRowsToInsert, self::INSERT_CHUNK_SIZE) as $chunk) {
                Invoice::query()->insert($chunk);
            }

            $createdCount = count($invoiceRowsToInsert);

            $batch->imported_rows = $createdCount;
            $batch->skipped_rows = count($evaluation['skipped_rows']);
            $batch->failed_rows = count($evaluation['failed_rows']);
            $batch->error_report_json = array_slice($evaluation['issues'], 0, 200);
            $batch->status = ImportBatchStatus::Completed;
            $batch->committed_at = now();
            $batch->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'import_batch.committed',
                entityType: 'import_batch',
                entityId: $batch->id,
                afterData: [
                    'filename' => $batch->filename,
                    'imported_rows' => $createdCount,
                    'skipped_rows' => $batch->skipped_rows,
                    'failed_rows' => $batch->failed_rows,
                ],
                userId: $actor->id,
                request: $request,
            );
        });

        return $batch->refresh();
    }

    /**
     * Atomically roll back a completed batch if zero payments have been posted to its invoices.
     */
    public function revert(
        Organization $organization,
        ImportBatch $batch,
        User $actor,
        ?Request $request = null,
    ): ImportBatch {
        if ($batch->status !== ImportBatchStatus::Completed) {
            throw new DomainException('Only completed import batches can be reverted.');
        }

        $batchInvoiceIds = Invoice::query()
            ->where('organization_id', $organization->id)
            ->where('import_batch_id', $batch->id)
            ->pluck('id');

        if ($batchInvoiceIds->isNotEmpty()) {
            $hasPayments = Payment::query()
                ->where('organization_id', $organization->id)
                ->whereIn('invoice_id', $batchInvoiceIds)
                ->exists();

            if ($hasPayments) {
                throw new DomainException(
                    'Cannot revert this batch because payments have already been recorded against one or more imported invoices.'
                );
            }
        }

        DB::transaction(function () use ($organization, $batch, $actor, $request): void {
            $deletedInvoices = Invoice::query()
                ->where('organization_id', $organization->id)
                ->where('import_batch_id', $batch->id)
                ->delete();

            // Clean up customers newly created by this batch that hold no other invoices
            $batchCustomers = Customer::query()
                ->where('organization_id', $organization->id)
                ->where('import_batch_id', $batch->id)
                ->doesntHave('invoices')
                ->get();

            foreach ($batchCustomers as $customer) {
                $customer->forceDelete();
            }

            $batch->status = ImportBatchStatus::Reverted;
            $batch->reverted_at = now();
            $batch->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'import_batch.reverted',
                entityType: 'import_batch',
                entityId: $batch->id,
                afterData: [
                    'filename' => $batch->filename,
                    'deleted_invoices' => $deletedInvoices,
                ],
                userId: $actor->id,
                request: $request,
            );
        });

        return $batch->refresh();
    }

    /**
     * @param  array<string, string|null>  $mapping
     * @return array{
     *   total_rows: int,
     *   valid_rows: list<array<string, mixed>>,
     *   skipped_rows: list<array<string, mixed>>,
     *   failed_rows: list<array<string, mixed>>,
     *   issues: list<array<string, mixed>>,
     *   quota_remaining: int
     * }
     */
    private function evaluateBatch(Organization $organization, ImportBatch $batch, array $mapping): array
    {
        $requiredFields = ['invoice_number', 'customer_name', 'due_date', 'total_amount'];

        foreach ($requiredFields as $field) {
            if (! isset($mapping[$field]) || trim((string) $mapping[$field]) === '') {
                throw new DomainException("Column mapping is missing required field: {$field}.");
            }
        }

        $parsed = $this->readCsv($batch->storage_path);
        $existingNumbers = Invoice::query()
            ->where('organization_id', $organization->id)
            ->pluck('invoice_number')
            ->map(static fn (string $num): string => strtolower(trim($num)))
            ->flip()
            ->all();

        $maxInvoices = (int) $this->entitlements->get($organization, 'max_active_invoices', 50);
        $currentActive = Invoice::query()
            ->where('organization_id', $organization->id)
            ->where('is_sample', false)
            ->whereIn('status', InvoiceStatus::activeQuotaValues())
            ->count();

        $quotaRemaining = max(0, $maxInvoices - $currentActive);

        $seenInFile = [];
        $validRows = [];
        $skippedRows = [];
        $failedRows = [];
        $issues = [];

        foreach ($parsed['rows'] as $index => $rawRow) {
            $rowNumber = $index + 2; // Header is row 1
            $invoiceNumber = $this->extractMappedValue($rawRow, $mapping['invoice_number']);
            $customerName = $this->extractMappedValue($rawRow, $mapping['customer_name']);
            $customerEmail = $this->extractMappedValue($rawRow, $mapping['customer_email'] ?? null);
            $rawIssueDate = $this->extractMappedValue($rawRow, $mapping['issue_date'] ?? null);
            $rawDueDate = $this->extractMappedValue($rawRow, $mapping['due_date']);
            $rawAmount = $this->extractMappedValue($rawRow, $mapping['total_amount']);
            $rawCurrency = $this->extractMappedValue($rawRow, $mapping['currency'] ?? null);
            $externalRef = $this->extractMappedValue($rawRow, $mapping['external_reference'] ?? null);
            $description = $this->extractMappedValue($rawRow, $mapping['description'] ?? null);

            if ($invoiceNumber === '') {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'invoice_number', 'message' => 'Invoice number is required.'];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            if (strlen($invoiceNumber) > 64) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'invoice_number', 'message' => 'Invoice number exceeds 64 characters.'];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $normalizedNumber = strtolower($invoiceNumber);

            if (isset($existingNumbers[$normalizedNumber]) || isset($seenInFile[$normalizedNumber])) {
                $reason = isset($existingNumbers[$normalizedNumber])
                    ? "Invoice '{$invoiceNumber}' already exists in workspace (skipped)."
                    : "Duplicate invoice '{$invoiceNumber}' within uploaded file (skipped).";

                $issue = ['row' => $rowNumber, 'type' => 'skipped', 'field' => 'invoice_number', 'message' => $reason];
                $skippedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            if ($customerName === '') {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'customer_name', 'message' => 'Customer company name is required.'];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            if ($customerEmail !== '' && filter_var($customerEmail, FILTER_VALIDATE_EMAIL) === false) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'customer_email', 'message' => "Invalid billing email '{$customerEmail}'."];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $dueDate = $this->parseDate($rawDueDate);

            if ($dueDate === null) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'due_date', 'message' => "Unrecognized due date '{$rawDueDate}'."];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $issueDate = $rawIssueDate !== '' ? $this->parseDate($rawIssueDate) : $dueDate->copy()->subDays(30);

            if ($issueDate === null) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'issue_date', 'message' => "Unrecognized issue date '{$rawIssueDate}'."];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            if ($dueDate->lessThan($issueDate)) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'due_date', 'message' => 'Due date cannot be earlier than issue date.'];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $cleanedAmount = $this->cleanNumericString($rawAmount);

            if ($cleanedAmount === null || MoneyMath::isZeroOrLess($cleanedAmount)) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'total_amount', 'message' => "Invalid positive amount '{$rawAmount}'."];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            if (MoneyMath::compare($cleanedAmount, '99999999999999.9999') > 0) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'total_amount', 'message' => 'Amount exceeds maximum ledger precision.'];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $currency = strtoupper($rawCurrency !== '' ? $rawCurrency : $organization->default_currency);

            if (! preg_match('/^[A-Z]{3}$/', $currency)) {
                $issue = ['row' => $rowNumber, 'type' => 'error', 'field' => 'currency', 'message' => "Invalid ISO-3 currency '{$rawCurrency}'."];
                $failedRows[] = $issue;
                $issues[] = $issue;

                continue;
            }

            $seenInFile[$normalizedNumber] = true;

            $validRows[] = [
                'row' => $rowNumber,
                'invoice_number' => $invoiceNumber,
                'customer_name' => Str::limit($customerName, 255, ''),
                'customer_email' => $customerEmail !== '' ? strtolower($customerEmail) : null,
                'issue_date' => $issueDate->toDateString(),
                'due_date' => $dueDate->toDateString(),
                'total_amount' => MoneyMath::normalize($cleanedAmount),
                'total_amount_display' => MoneyMath::toDisplay($cleanedAmount),
                'currency' => $currency,
                'external_reference' => $externalRef !== '' ? Str::limit($externalRef, 120, '') : null,
                'description' => $description !== '' ? Str::limit($description, 1000, '') : null,
            ];
        }

        return [
            'total_rows' => count($parsed['rows']),
            'valid_rows' => $validRows,
            'skipped_rows' => $skippedRows,
            'failed_rows' => $failedRows,
            'issues' => $issues,
            'quota_remaining' => $quotaRemaining,
        ];
    }

    /**
     * Parse an Excel .xlsx archive natively without external packages.
     *
     * @return array{headers: list<string>, rows: list<array<string, string>>}
     */
    private function readXlsxContent(string $binaryContent): array
    {
        if (! class_exists(ZipArchive::class)) {
            throw new DomainException('Excel (.xlsx) support requires the PHP zip extension. Please upload a .csv file.');
        }

        $tmpFile = tempnam(sys_get_temp_dir(), 'rw_xlsx_');

        if ($tmpFile === false) {
            throw new DomainException('Unable to allocate temporary storage for Excel workbook.');
        }

        file_put_contents($tmpFile, $binaryContent);
        $zip = new ZipArchive;

        if ($zip->open($tmpFile) !== true) {
            @unlink($tmpFile);
            throw new DomainException('Unable to read Excel (.xlsx) workbook. Ensure the file is not password-protected or corrupted.');
        }

        try {
            $sharedStrings = [];
            $sharedXmlRaw = $zip->getFromName('xl/sharedStrings.xml');

            if (is_string($sharedXmlRaw)) {
                $sharedXml = @simplexml_load_string($sharedXmlRaw);

                if ($sharedXml instanceof SimpleXMLElement) {
                    $sharedXml->registerXPathNamespace('s', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');
                    $siNodes = $sharedXml->xpath('//s:si') ?: [];

                    foreach ($siNodes as $si) {
                        $si->registerXPathNamespace('s', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');
                        $textNodes = $si->xpath('.//s:t') ?: [];
                        $buffer = '';

                        foreach ($textNodes as $t) {
                            $buffer .= (string) $t;
                        }

                        $sharedStrings[] = $buffer;
                    }
                }
            }

            $sheetNames = [];

            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entryName = $zip->getNameIndex($i);

                if (is_string($entryName) && preg_match('#^xl/worksheets/sheet\d+\.xml$#', $entryName)) {
                    $sheetNames[] = $entryName;
                }
            }

            natsort($sheetNames);

            if ($sheetNames === []) {
                throw new DomainException('The Excel workbook contains no readable worksheets.');
            }

            $matrix = [];

            foreach ($sheetNames as $sheetPath) {
                $sheetRaw = $zip->getFromName($sheetPath);

                if (! is_string($sheetRaw)) {
                    continue;
                }

                $sheetXml = @simplexml_load_string($sheetRaw);

                if (! $sheetXml instanceof SimpleXMLElement) {
                    continue;
                }

                $sheetXml->registerXPathNamespace('s', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');
                $rowNodes = $sheetXml->xpath('//s:sheetData/s:row') ?: [];

                foreach ($rowNodes as $rowNode) {
                    $rowNode->registerXPathNamespace('s', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');
                    $cellNodes = $rowNode->xpath('./s:c') ?: [];
                    $rowCells = [];

                    foreach ($cellNodes as $cell) {
                        $ref = (string) ($cell['r'] ?? '');
                        $colIndex = $this->excelRefToColumnIndex($ref, count($rowCells));
                        $type = (string) ($cell['t'] ?? '');
                        $value = '';

                        if ($type === 's') {
                            $idx = (int) ((string) ($cell->v ?? -1));
                            $value = $sharedStrings[$idx] ?? '';
                        } elseif ($type === 'inlineStr') {
                            $cell->registerXPathNamespace('s', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');
                            $inlineNodes = $cell->xpath('.//s:t') ?: [];

                            foreach ($inlineNodes as $t) {
                                $value .= (string) $t;
                            }
                        } else {
                            $value = (string) ($cell->v ?? '');
                        }

                        $rowCells[$colIndex] = trim($value);
                    }

                    if ($rowCells !== []) {
                        $maxCol = max(array_keys($rowCells));
                        $denseRow = [];

                        for ($c = 0; $c <= $maxCol; $c++) {
                            $denseRow[] = $rowCells[$c] ?? '';
                        }

                        if (implode('', $denseRow) !== '') {
                            $matrix[] = $denseRow;
                        }
                    }
                }

                if ($matrix !== []) {
                    break;
                }
            }

            if ($matrix === []) {
                return ['headers' => [], 'rows' => []];
            }

            $rawHeaders = array_shift($matrix);
            $headers = [];
            $seenHeaders = [];

            foreach ($rawHeaders as $idx => $header) {
                $base = trim($header) !== '' ? trim($header) : 'Column '.($idx + 1);
                $unique = $base;
                $suffix = 2;

                while (isset($seenHeaders[strtolower($unique)])) {
                    $unique = "{$base} ({$suffix})";
                    $suffix++;
                }

                $seenHeaders[strtolower($unique)] = true;
                $headers[] = $unique;
            }

            $rows = [];

            foreach ($matrix as $line) {
                $assoc = [];
                $hasNonEmpty = false;

                foreach ($headers as $idx => $headerName) {
                    $val = trim((string) ($line[$idx] ?? ''));
                    $assoc[$headerName] = $val;

                    if ($val !== '') {
                        $hasNonEmpty = true;
                    }
                }

                if ($hasNonEmpty) {
                    $rows[] = $assoc;
                }
            }

            return ['headers' => $headers, 'rows' => $rows];
        } finally {
            $zip->close();
            @unlink($tmpFile);
        }
    }

    private function excelRefToColumnIndex(string $cellRef, int $fallback): int
    {
        if (! preg_match('/^([A-Z]+)\d+$/i', $cellRef, $matches)) {
            return $fallback;
        }

        $letters = strtoupper($matches[1]);
        $index = 0;

        for ($i = 0, $len = strlen($letters); $i < $len; $i++) {
            $index = ($index * 26) + (ord($letters[$i]) - ord('A') + 1);
        }

        return max(0, $index - 1);
    }

    /**
     * @param  list<string>  $headers
     * @param  list<array<string, string>>  $rows
     */
    private function serializeNormalizedCsv(array $headers, array $rows): string
    {
        $stream = fopen('php://temp', 'r+');

        if ($stream === false) {
            return '';
        }

        fputcsv($stream, $headers, ',', '"', '');

        foreach ($rows as $row) {
            $ordered = [];

            foreach ($headers as $header) {
                $ordered[] = $row[$header] ?? '';
            }

            fputcsv($stream, $ordered, ',', '"', '');
        }

        rewind($stream);
        $csv = stream_get_contents($stream);
        fclose($stream);

        return is_string($csv) ? $csv : '';
    }

    /**
     * @return array{headers: list<string>, rows: list<array<string, string>>}
     */
    private function readCsv(string $relativePath): array
    {
        if (! Storage::disk('local')->exists($relativePath)) {
            throw new DomainException('Stored spreadsheet file could not be found.');
        }

        $stream = Storage::disk('local')->readStream($relativePath);

        if ($stream === null) {
            throw new DomainException('Unable to read stored spreadsheet file.');
        }

        $headers = [];
        $rows = [];

        try {
            $firstLine = fgets($stream);

            if ($firstLine === false) {
                return ['headers' => [], 'rows' => []];
            }

            $delimiter = $this->detectCsvDelimiter($firstLine);
            rewind($stream);

            $firstRow = fgetcsv($stream, 0, $delimiter, '"', '');

            if (! is_array($firstRow)) {
                return ['headers' => [], 'rows' => []];
            }

            $seenHeaders = [];

            foreach ($firstRow as $idx => $header) {
                $clean = trim((string) $header);

                if ($idx === 0) {
                    // Strip UTF-8 BOM emitted by Excel
                    $clean = (string) preg_replace('/^\xEF\xBB\xBF/', '', $clean);
                }

                $base = $clean !== '' ? $clean : 'Column '.($idx + 1);
                $unique = $base;
                $suffix = 2;

                while (isset($seenHeaders[strtolower($unique)])) {
                    $unique = "{$base} ({$suffix})";
                    $suffix++;
                }

                $seenHeaders[strtolower($unique)] = true;
                $headers[] = $unique;
            }

            while (($line = fgetcsv($stream, 0, $delimiter, '"', '')) !== false) {
                if ($line === [null]) {
                    continue;
                }

                $assoc = [];
                $hasNonEmpty = false;

                foreach ($headers as $idx => $headerName) {
                    $val = trim((string) ($line[$idx] ?? ''));
                    $assoc[$headerName] = $val;

                    if ($val !== '') {
                        $hasNonEmpty = true;
                    }
                }

                if ($hasNonEmpty) {
                    $rows[] = $assoc;
                }
            }
        } finally {
            fclose($stream);
        }

        return ['headers' => $headers, 'rows' => $rows];
    }

    private function detectCsvDelimiter(string $headerLine): string
    {
        $unquoted = (string) preg_replace('/"[^"]*"/', '', $headerLine);
        $candidates = [',', ';', "\t", '|'];
        $best = ',';
        $bestCount = 0;

        foreach ($candidates as $candidate) {
            $count = substr_count($unquoted, $candidate);

            if ($count > $bestCount) {
                $bestCount = $count;
                $best = $candidate;
            }
        }

        return $best;
    }

    /**
     * @param  list<string>  $headers
     * @return array<string, string|null>
     */
    private function suggestMapping(array $headers): array
    {
        $normalizedHeaders = [];

        foreach ($headers as $header) {
            $normalizedHeaders[$this->normalizeHeaderKey($header)] = $header;
        }

        $suggested = [];

        foreach (self::HEADER_SYNONYMS as $targetField => $synonyms) {
            $suggested[$targetField] = null;

            foreach ($synonyms as $synonym) {
                $key = $this->normalizeHeaderKey($synonym);

                if (isset($normalizedHeaders[$key])) {
                    $suggested[$targetField] = $normalizedHeaders[$key];

                    break;
                }
            }
        }

        return $suggested;
    }

    private function normalizeHeaderKey(string $header): string
    {
        $normalized = (string) preg_replace('/[\s\-]+/', '_', strtolower(trim($header)));

        return trim($normalized, '_');
    }

    /**
     * @param  array<string, string>  $row
     */
    private function extractMappedValue(array $row, ?string $column): string
    {
        if ($column === null || $column === '' || ! array_key_exists($column, $row)) {
            return '';
        }

        return trim($row[$column]);
    }

    private function parseDate(string $value): ?Carbon
    {
        if ($value === '') {
            return null;
        }

        // Convert Excel serial date numbers (e.g., 46377 -> 2026-12-21)
        if (is_numeric($value)) {
            $serial = (float) $value;

            if ($serial >= 20000 && $serial <= 80000) {
                return Carbon::create(1899, 12, 30, 0, 0, 0, 'UTC')
                    ->addDays((int) floor($serial))
                    ->startOfDay();
            }
        }

        try {
            return Carbon::parse($value)->startOfDay();
        } catch (Throwable) {
            return null;
        }
    }

    private function cleanNumericString(string $raw): ?string
    {
        $cleaned = trim((string) preg_replace('/[^0-9.,\-]/', '', $raw));

        if ($cleaned === '') {
            return null;
        }

        $lastComma = strrpos($cleaned, ',');
        $lastDot = strrpos($cleaned, '.');

        if ($lastComma !== false && $lastDot !== false) {
            if ($lastComma > $lastDot) {
                // European format: 3.450,00 -> 3450.00
                $cleaned = str_replace('.', '', $cleaned);
                $cleaned = str_replace(',', '.', $cleaned);
            } else {
                // US/UK format: 3,450.00 -> 3450.00
                $cleaned = str_replace(',', '', $cleaned);
            }
        } elseif ($lastComma !== false) {
            $decimals = strlen($cleaned) - $lastComma - 1;

            if (substr_count($cleaned, ',') === 1 && $decimals >= 1 && $decimals <= 2) {
                $cleaned = str_replace(',', '.', $cleaned);
            } else {
                $cleaned = str_replace(',', '', $cleaned);
            }
        }

        if (! is_numeric($cleaned)) {
            return null;
        }

        return $cleaned;
    }
}
