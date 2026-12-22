<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Invoices\Models\ImportBatch;
use App\Domains\Invoices\Services\CsvImportService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

final class ImportController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly CsvImportService $csvImportService,
    ) {}

    public function index(): JsonResponse
    {
        $batches = ImportBatch::query()
            ->with('uploadedBy:id,name')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(static fn (ImportBatch $batch): array => [
                'id' => $batch->id,
                'filename' => $batch->filename,
                'status' => $batch->status->value,
                'total_rows' => $batch->total_rows,
                'imported_rows' => $batch->imported_rows,
                'skipped_rows' => $batch->skipped_rows,
                'failed_rows' => $batch->failed_rows,
                'uploaded_by' => $batch->uploadedBy->name ?? 'System',
                'committed_at' => $batch->committed_at?->toIso8601String(),
                'reverted_at' => $batch->reverted_at?->toIso8601String(),
                'created_at' => $batch->created_at?->toIso8601String(),
            ])
            ->values();

        return response()->json(['data' => $batches]);
    }

    public function upload(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt,xlsx', 'max:10240'],
        ]);

        /** @var UploadedFile $file */
        $file = $request->file('file');
        $organization = $this->tenantContext->organization();

        try {
            $result = $this->csvImportService->upload($organization, $file, $actor);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'batch' => [
                'id' => $result['batch']->id,
                'filename' => $result['batch']->filename,
                'status' => $result['batch']->status->value,
                'total_rows' => $result['batch']->total_rows,
            ],
            'headers' => $result['headers'],
            'sample_rows' => $result['sample_rows'],
            'suggested_mapping' => $result['suggested_mapping'],
        ], 201);
    }

    public function preview(Request $request, int $batchId): JsonResponse
    {
        $validated = $request->validate([
            'column_mapping' => ['required', 'array'],
            'column_mapping.invoice_number' => ['required', 'string'],
            'column_mapping.customer_name' => ['required', 'string'],
            'column_mapping.customer_email' => ['nullable', 'string'],
            'column_mapping.issue_date' => ['nullable', 'string'],
            'column_mapping.due_date' => ['required', 'string'],
            'column_mapping.total_amount' => ['required', 'string'],
            'column_mapping.currency' => ['nullable', 'string'],
            'column_mapping.external_reference' => ['nullable', 'string'],
            'column_mapping.description' => ['nullable', 'string'],
        ]);

        $organization = $this->tenantContext->organization();
        $batch = ImportBatch::query()->findOrFail($batchId);

        try {
            $result = $this->csvImportService->preview(
                $organization,
                $batch,
                $validated['column_mapping']
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'batch' => [
                'id' => $result['batch']->id,
                'filename' => $result['batch']->filename,
                'status' => $result['batch']->status->value,
                'total_rows' => $result['batch']->total_rows,
            ],
            'summary' => $result['summary'],
            'preview_rows' => $result['preview_rows'],
            'errors' => $result['errors'],
        ]);
    }

    public function commit(Request $request, int $batchId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $batch = ImportBatch::query()->findOrFail($batchId);

        try {
            $committed = $this->csvImportService->commit($organization, $batch, $actor, $request);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'batch' => [
                'id' => $committed->id,
                'filename' => $committed->filename,
                'status' => $committed->status->value,
                'total_rows' => $committed->total_rows,
                'imported_rows' => $committed->imported_rows,
                'skipped_rows' => $committed->skipped_rows,
                'failed_rows' => $committed->failed_rows,
                'committed_at' => $committed->committed_at?->toIso8601String(),
            ],
        ]);
    }

    public function revert(Request $request, int $batchId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $batch = ImportBatch::query()->findOrFail($batchId);

        try {
            $reverted = $this->csvImportService->revert($organization, $batch, $actor, $request);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'batch' => [
                'id' => $reverted->id,
                'filename' => $reverted->filename,
                'status' => $reverted->status->value,
                'reverted_at' => $reverted->reverted_at?->toIso8601String(),
            ],
        ]);
    }
}
