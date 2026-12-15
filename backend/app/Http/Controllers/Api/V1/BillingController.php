<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Ai\Services\AiCreditService;
use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Billing\Services\MerchantOfRecordService;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\OrganizationInvitation;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\InvoiceStatus;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class BillingController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly EntitlementService $entitlements,
        private readonly MerchantOfRecordService $morService,
        private readonly AiCreditService $aiCredits,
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

        return response()->json([
            'driver' => $this->morService->driver(),
            'plans' => $plans,
        ]);
    }

    public function entitlements(): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $subscription = $organization->activeSubscription()->with('plan')->first();
        $allEntitlements = $this->entitlements->all($organization);

        $activeInvoicesUsed = Invoice::query()
            ->where('is_sample', false)
            ->whereIn('status', InvoiceStatus::activeQuotaValues())
            ->count();

        $seatsUsed = OrganizationMembership::query()
            ->where('organization_id', $organization->id)
            ->count()
            + OrganizationInvitation::query()
                ->whereNull('accepted_at')
                ->where('expires_at', '>', now())
                ->count();

        $aiUsage = $this->aiCredits->usage($organization);

        return response()->json([
            'billing_driver' => $this->morService->driver(),
            'subscription' => $subscription !== null ? [
                'plan_code' => $subscription->plan?->code,
                'plan_name' => $subscription->plan?->name,
                'monthly_price_cents' => $subscription->plan->monthly_price_cents ?? 0,
                'currency' => $subscription->plan->currency ?? 'USD',
                'status' => $subscription->status->value,
                'billing_period' => $subscription->billing_period,
                'provider' => $subscription->provider,
                'current_period_end' => $subscription->current_period_end?->toIso8601String(),
                'cancel_at_period_end' => $subscription->cancel_at_period_end,
                'grace_period_ends_at' => $subscription->grace_period_ends_at?->toIso8601String(),
            ] : null,
            'entitlements' => $allEntitlements,
            'usage' => [
                'active_invoices_used' => $activeInvoicesUsed,
                'max_active_invoices' => (int) ($allEntitlements['max_active_invoices'] ?? 10),
                'team_seats_used' => $seatsUsed,
                'max_team_seats' => (int) ($allEntitlements['max_team_seats'] ?? 2),
                'ai_credits_used' => $aiUsage['used'],
                'monthly_ai_credits' => (int) ($allEntitlements['monthly_ai_credits'] ?? 50),
            ],
        ]);
    }

    public function checkout(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'plan_code' => ['required', 'string', 'max:50'],
        ]);

        $plan = Plan::query()
            ->where('code', strtolower(trim($validated['plan_code'])))
            ->where('is_public', true)
            ->first();

        if ($plan === null) {
            return response()->json(['message' => 'Selected plan is unavailable.'], 404);
        }

        $organization = $this->tenantContext->organization();

        try {
            $result = $this->morService->initiateCheckout($organization, $plan, $actor, $request);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($result);
    }

    public function portal(): JsonResponse
    {
        $organization = $this->tenantContext->organization();

        return response()->json($this->morService->createPortalSession($organization));
    }

    public function cancel(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        try {
            $subscription = $this->morService->cancelAtPeriodEnd($organization, $actor, $request);
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Your subscription will remain active until the end of the current billing period and then revert to Starter.',
            'cancel_at_period_end' => $subscription->cancel_at_period_end,
            'current_period_end' => $subscription->current_period_end?->toIso8601String(),
        ]);
    }
}
