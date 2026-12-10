<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Invoices\Services\ReportsService;
use App\Http\Controllers\Controller;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ReportsController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly ReportsService $reportsService,
    ) {}

    public function monthlySummary(Request $request): JsonResponse
    {
        $months = (int) $request->query('months', '12');

        return response()->json(
            $this->reportsService->monthlySummary($this->tenantContext->organization(), $months)
        );
    }

    public function customerStatement(Request $request, int $customerId): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['sometimes', 'nullable', 'date'],
            'to' => ['sometimes', 'nullable', 'date', 'after_or_equal:from'],
        ]);

        return response()->json(
            $this->reportsService->customerStatement(
                organization: $this->tenantContext->organization(),
                customerId: $customerId,
                fromDate: $validated['from'] ?? null,
                toDate: $validated['to'] ?? null,
            )
        );
    }

    public function exportAgingCsv(): StreamedResponse
    {
        $organization = $this->tenantContext->organization();
        $rows = $this->reportsService->agingCsvRows($organization);
        $filename = 'remitward-ar-aging-'.now($organization->timezone)->format('Y-m-d').'.csv';

        return response()->streamDownload(static function () use ($rows): void {
            $handle = fopen('php://output', 'w');

            if ($handle === false) {
                return;
            }

            // Emit UTF-8 BOM for seamless Excel compatibility
            fwrite($handle, "\xEF\xBB\xBF");

            foreach ($rows as $row) {
                fputcsv($handle, $row, ',', '"', '');
            }

            fclose($handle);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }
}
