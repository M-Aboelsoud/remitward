<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Services\EntitlementService;
use App\Http\Controllers\Controller;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;

final class BillingController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly EntitlementService $entitlements,
    ) {}

    public function plans(): JsonResponse
    {
        $plans = Plan::query()
            ->where('is_public', true)
            ->orderBy('monthly_price_cents')
            ->get()
            ->map(static fn (Plan $plan): array => [
                'code' => $plan->code,
                'name' => $plan->name,
                'monthly_price_cents' => $plan->monthly_price_cents,
                'currency' => $plan->currency,
                'entitlements' => $plan->entitlements_json,
            ]);

        return response()->json(['plans' => $plans]);
    }

    public function entitlements(): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $subscription = $organization->activeSubscription()->with('plan')->first();

        return response()->json([
            'subscription' => $subscription !== null ? [
                'plan_code' => $subscription->plan?->code,
                'plan_name' => $subscription->plan?->name,
                'status' => $subscription->status->value,
                'billing_period' => $subscription->billing_period,
                'current_period_end' => $subscription->current_period_end,
            ] : null,
            'entitlements' => $this->entitlements->all($organization),
        ]);
    }
}
