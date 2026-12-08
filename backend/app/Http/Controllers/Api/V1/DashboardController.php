<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Invoices\Services\ReceivablesAnalyticsService;
use App\Http\Controllers\Controller;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;

final class DashboardController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly ReceivablesAnalyticsService $analytics,
    ) {}

    public function summary(): JsonResponse
    {
        return response()->json(
            $this->analytics->summary($this->tenantContext->organization())
        );
    }
}
