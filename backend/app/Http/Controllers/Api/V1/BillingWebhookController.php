<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Services\MerchantOfRecordService;
use App\Domains\Organizations\Models\Organization;
use App\Http\Controllers\Controller;
use App\Support\Enums\SubscriptionStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

final class BillingWebhookController extends Controller
{
    public function __construct(
        private readonly MerchantOfRecordService $morService,
    ) {}

    public function handle(Request $request, string $provider): JsonResponse
    {
        $normalizedProvider = strtolower(trim($provider));
        $rawPayload = $request->getContent();

        if ($normalizedProvider === 'lemonsqueezy') {
            $secret = (string) config('remitward.billing.lemonsqueezy.webhook_secret', '');
            $signature = (string) $request->header('X-Signature', '');

            if ($secret === '' || $signature === '' || ! hash_equals(hash_hmac('sha256', $rawPayload, $secret), $signature)) {
                return response()->json(['message' => 'Invalid Lemon Squeezy webhook signature.'], 401);
            }

            return $this->processLemonSqueezy($request);
        }

        if ($normalizedProvider === 'paddle') {
            $secret = (string) config('remitward.billing.paddle.webhook_secret', '');
            $header = (string) $request->header('Paddle-Signature', '');

            if ($secret === '' || ! $this->verifyPaddleSignature($header, $rawPayload, $secret)) {
                return response()->json(['message' => 'Invalid Paddle webhook signature.'], 401);
            }

            return $this->processPaddle($request);
        }

        return response()->json(['message' => 'Unknown billing provider.'], 404);
    }

    private function processLemonSqueezy(Request $request): JsonResponse
    {
        $eventName = (string) $request->input('meta.event_name', '');
        $orgId = (int) $request->input('meta.custom_data.organization_id', 0);
        $planCode = strtolower(trim((string) $request->input('meta.custom_data.plan_code', '')));

        $organization = $orgId > 0 ? Organization::query()->find($orgId) : null;
        if ($organization === null) {
            return response()->json(['received' => true]);
        }

        $statusAttr = strtolower((string) $request->input('data.attributes.status', 'active'));
        $renewsAt = $request->input('data.attributes.renews_at') ?? $request->input('data.attributes.ends_at');
        $periodEnd = is_string($renewsAt) && $renewsAt !== '' ? Carbon::parse($renewsAt) : null;

        $externalSubId = (string) $request->input('data.id', '');
        $externalCustId = (string) $request->input('data.attributes.customer_id', '');

        $isCanceled = in_array($eventName, ['subscription_cancelled', 'subscription_expired'], true)
            || in_array($statusAttr, ['cancelled', 'expired'], true);

        $plan = $isCanceled
            ? Plan::query()->where('code', 'starter')->first()
            : Plan::query()->where('code', $planCode)->first();

        if ($plan === null) {
            return response()->json(['received' => true]);
        }

        $mappedStatus = $statusAttr === 'past_due'
            ? SubscriptionStatus::PastDue
            : SubscriptionStatus::Active;

        $this->morService->applyPlanChange(
            organization: $organization,
            targetPlan: $plan,
            provider: 'lemonsqueezy',
            externalSubscriptionId: $externalSubId !== '' ? $externalSubId : null,
            externalCustomerId: $externalCustId !== '' ? $externalCustId : null,
            currentPeriodEnd: $isCanceled ? null : $periodEnd,
            request: $request,
            overrideStatus: $mappedStatus,
        );

        return response()->json(['received' => true]);
    }

    private function processPaddle(Request $request): JsonResponse
    {
        $eventType = (string) $request->input('event_type', '');
        $handledEvents = [
            'subscription.activated',
            'subscription.updated',
            'subscription.past_due',
            'subscription.paused',
            'subscription.canceled',
        ];

        if (! in_array($eventType, $handledEvents, true)) {
            return response()->json(['received' => true]);
        }

        $orgId = (int) $request->input('data.custom_data.organization_id', 0);
        $planCode = strtolower(trim((string) $request->input('data.custom_data.plan_code', '')));

        $organization = $orgId > 0 ? Organization::query()->find($orgId) : null;
        if ($organization === null) {
            return response()->json(['received' => true]);
        }

        $statusAttr = strtolower((string) $request->input('data.status', 'active'));
        $nextBilled = $request->input('data.next_billed_at')
            ?? $request->input('data.current_billing_period.ends_at');
        $periodEnd = is_string($nextBilled) && $nextBilled !== '' ? Carbon::parse($nextBilled) : null;

        $externalSubId = (string) $request->input('data.id', '');
        $externalCustId = (string) $request->input('data.customer_id', '');

        $isCanceledOrPaused = in_array($eventType, ['subscription.canceled', 'subscription.paused'], true)
            || in_array($statusAttr, ['canceled', 'paused'], true);

        $plan = $isCanceledOrPaused
            ? Plan::query()->where('code', 'starter')->first()
            : Plan::query()->where('code', $planCode)->first();

        if ($plan === null) {
            return response()->json(['received' => true]);
        }

        $mappedStatus = ($eventType === 'subscription.past_due' || $statusAttr === 'past_due')
            ? SubscriptionStatus::PastDue
            : SubscriptionStatus::Active;

        $this->morService->applyPlanChange(
            organization: $organization,
            targetPlan: $plan,
            provider: 'paddle',
            externalSubscriptionId: $externalSubId !== '' ? $externalSubId : null,
            externalCustomerId: $externalCustId !== '' ? $externalCustId : null,
            currentPeriodEnd: $isCanceledOrPaused ? null : $periodEnd,
            request: $request,
            overrideStatus: $mappedStatus,
        );

        return response()->json(['received' => true]);
    }

    private function verifyPaddleSignature(string $header, string $rawPayload, string $secret): bool
    {
        if ($header === '') {
            return false;
        }

        $parts = [];
        foreach (explode(';', $header) as $segment) {
            $pair = explode('=', trim($segment), 2);
            if (count($pair) === 2) {
                $parts[$pair[0]] = $pair[1];
            }
        }

        if (! isset($parts['ts'], $parts['h1']) || ! ctype_digit($parts['ts'])) {
            return false;
        }

        if (abs(time() - (int) $parts['ts']) > 300) {
            return false;
        }

        $expected = hash_hmac('sha256', "{$parts['ts']}:{$rawPayload}", $secret);

        return hash_equals($expected, $parts['h1']);
    }
}
