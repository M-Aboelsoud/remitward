<?php

declare(strict_types=1);

namespace App\Domains\Billing\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Models\Subscription;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\SubscriptionStatus;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;

final class MerchantOfRecordService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    public function driver(): string
    {
        return strtolower(trim((string) config('remitward.billing.driver', 'manual')));
    }

    /**
     * Initiate a plan upgrade/change or return a hosted/overlay Merchant of Record checkout session.
     *
     * @return array{
     *     mode: 'instant'|'hosted'|'paddle_overlay',
     *     checkout_url: string|null,
     *     transaction_id: string|null,
     *     customer_email: string|null,
     *     message: string
     * }
     */
    public function initiateCheckout(
        Organization $organization,
        Plan $targetPlan,
        User $actor,
        ?Request $request = null,
    ): array {
        $driver = $this->driver();
        $existing = $organization->activeSubscription()->with('plan')->first();

        if (
            $driver !== 'manual'
            && $targetPlan->monthly_price_cents === 0
            && $existing !== null
            && $existing->external_subscription_id !== null
            && ($existing->plan->monthly_price_cents ?? 0) > 0
        ) {
            throw new DomainException(
                'To return to the free Starter plan, cancel your active paid subscription via Manage Billing Portal so recurring billing stops cleanly.'
            );
        }

        if ($driver === 'manual' || $targetPlan->monthly_price_cents === 0) {
            $this->applyPlanChange(
                organization: $organization,
                targetPlan: $targetPlan,
                provider: $driver,
                externalSubscriptionId: null,
                externalCustomerId: null,
                currentPeriodEnd: $targetPlan->monthly_price_cents === 0 ? null : now()->addMonth(),
                actorId: $actor->id,
                request: $request,
            );

            return [
                'mode' => 'instant',
                'checkout_url' => null,
                'transaction_id' => null,
                'customer_email' => null,
                'message' => "Workspace plan switched to {$targetPlan->name}.",
            ];
        }

        if ($driver === 'paddle') {
            $paddle = $this->createPaddleCheckout($organization, $targetPlan, $existing?->external_customer_id);

            return [
                'mode' => 'paddle_overlay',
                'checkout_url' => $paddle['checkout_url'],
                'transaction_id' => $paddle['transaction_id'],
                'customer_email' => $actor->email,
                'message' => 'Opening secure Paddle checkout.',
            ];
        }

        if ($driver === 'lemonsqueezy') {
            $url = $this->createLemonSqueezyCheckout($organization, $targetPlan, $actor);

            return [
                'mode' => 'hosted',
                'checkout_url' => $url,
                'transaction_id' => null,
                'customer_email' => null,
                'message' => 'Redirecting to secure Lemon Squeezy checkout.',
            ];
        }

        throw new DomainException("Unsupported billing driver '{$driver}'.");
    }

    /**
     * Return a hosted customer billing portal URL when supported by the active MoR driver.
     *
     * @return array{supported: bool, portal_url: string|null, message: string}
     */
    public function createPortalSession(Organization $organization): array
    {
        $driver = $this->driver();
        $subscription = $organization->activeSubscription()->first();

        if ($driver === 'lemonsqueezy' && $subscription?->external_subscription_id !== null) {
            $apiKey = (string) config('remitward.billing.lemonsqueezy.api_key', '');

            if ($apiKey !== '') {
                $response = Http::timeout(10)
                    ->withToken($apiKey)
                    ->accept('application/vnd.api+json')
                    ->get("https://api.lemonsqueezy.com/v1/subscriptions/{$subscription->external_subscription_id}");

                $portalUrl = $response->json('data.attributes.urls.customer_portal');

                if ($response->successful() && is_string($portalUrl) && $portalUrl !== '') {
                    return [
                        'supported' => true,
                        'portal_url' => $portalUrl,
                        'message' => 'Opening Lemon Squeezy customer portal.',
                    ];
                }
            }
        }

        if ($driver === 'paddle' && $subscription?->external_customer_id !== null) {
            $apiKey = (string) config('remitward.billing.paddle.api_key', '');
            $baseUrl = config('remitward.billing.paddle.environment') === 'production'
                ? 'https://api.paddle.com'
                : 'https://sandbox-api.paddle.com';

            if ($apiKey !== '') {
                $response = Http::timeout(10)
                    ->withToken($apiKey)
                    ->post("{$baseUrl}/customers/{$subscription->external_customer_id}/portal-sessions", [
                        'subscription_ids' => $subscription->external_subscription_id !== null
                            ? [$subscription->external_subscription_id]
                            : [],
                    ]);

                $portalUrl = $response->json('data.urls.general.overview');

                if ($response->successful() && is_string($portalUrl) && $portalUrl !== '') {
                    return [
                        'supported' => true,
                        'portal_url' => $portalUrl,
                        'message' => 'Opening Paddle billing portal.',
                    ];
                }
            }
        }

        return [
            'supported' => false,
            'portal_url' => null,
            'message' => 'Billing portal is managed directly inside RemitWard for your current subscription.',
        ];
    }

    public function cancelAtPeriodEnd(
        Organization $organization,
        User $actor,
        ?Request $request = null,
    ): Subscription {
        /** @var Subscription|null $subscription */
        $subscription = $organization->activeSubscription()->with('plan')->first();

        if ($subscription === null || ($subscription->plan->monthly_price_cents ?? 0) === 0) {
            throw new DomainException('Your workspace is already on the free Starter plan.');
        }

        $subscription->forceFill([
            'cancel_at_period_end' => true,
        ])->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'billing.subscription.cancel_scheduled',
            entityType: 'subscription',
            entityId: $subscription->id,
            afterData: [
                'plan_code' => $subscription->plan?->code,
                'current_period_end' => $subscription->current_period_end?->toIso8601String(),
            ],
            userId: $actor->id,
            request: $request,
        );

        return $subscription->refresh();
    }

    /**
     * Apply a verified subscription state update from either checkout or a signed MoR webhook.
     */
    public function applyPlanChange(
        Organization $organization,
        Plan $targetPlan,
        string $provider,
        ?string $externalSubscriptionId,
        ?string $externalCustomerId,
        ?Carbon $currentPeriodEnd,
        ?int $actorId = null,
        ?Request $request = null,
        ?SubscriptionStatus $overrideStatus = null,
    ): Subscription {
        $existing = $organization->activeSubscription()->with('plan')->first();
        $before = $existing !== null ? [
            'plan_code' => $existing->plan?->code,
            'status' => $existing->status->value,
        ] : null;

        $status = $overrideStatus ?? SubscriptionStatus::Active;
        $graceDays = max(1, (int) config('remitward.billing.grace_period_days', 5));

        $pastDueStatus = SubscriptionStatus::tryFrom('past_due');
        $graceEndsAt = $status === SubscriptionStatus::PastDue
            ? now()->addDays($graceDays)
            : null;

        $subscription = Subscription::query()->create([
            'organization_id' => $organization->id,
            'plan_id' => $targetPlan->id,
            'status' => $status,
            'billing_period' => 'monthly',
            'provider' => $provider,
            'external_subscription_id' => $externalSubscriptionId,
            'external_customer_id' => $externalCustomerId,
            'current_period_end' => $currentPeriodEnd,
            'cancel_at_period_end' => false,
            'grace_period_ends_at' => $graceEndsAt,
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'billing.subscription.updated',
            entityType: 'subscription',
            entityId: $subscription->id,
            beforeData: $before,
            afterData: [
                'plan_code' => $targetPlan->code,
                'status' => $status->value,
                'provider' => $provider,
                'external_subscription_id' => $externalSubscriptionId,
            ],
            userId: $actorId,
            request: $request,
        );

        return $subscription;
    }

    /**
     * @return array{transaction_id: string, checkout_url: string|null}
     */
    private function createPaddleCheckout(
        Organization $organization,
        Plan $targetPlan,
        ?string $existingCustomerId,
    ): array {
        $apiKey = (string) config('remitward.billing.paddle.api_key', '');
        $priceId = (string) config("remitward.billing.paddle.price_ids.{$targetPlan->code}", '');

        if ($apiKey === '' || $priceId === '') {
            throw new DomainException("Paddle price ID is not configured for plan '{$targetPlan->code}'.");
        }

        $baseUrl = config('remitward.billing.paddle.environment') === 'production'
            ? 'https://api.paddle.com'
            : 'https://sandbox-api.paddle.com';

        $payload = [
            'items' => [
                ['price_id' => $priceId, 'quantity' => 1],
            ],
            'custom_data' => [
                'organization_id' => (string) $organization->id,
                'plan_code' => $targetPlan->code,
            ],
        ];

        if ($existingCustomerId !== null && $existingCustomerId !== '') {
            $payload['customer_id'] = $existingCustomerId;
        }

        $response = Http::timeout(12)
            ->withToken($apiKey)
            ->post("{$baseUrl}/transactions", $payload);

        $transactionId = $response->json('data.id');
        $checkoutUrl = $response->json('data.checkout.url');

        if (! $response->successful() || ! is_string($transactionId) || $transactionId === '') {
            throw new DomainException('Unable to create Paddle checkout session. Please verify your Paddle configuration.');
        }

        return [
            'transaction_id' => $transactionId,
            'checkout_url' => is_string($checkoutUrl) && $checkoutUrl !== '' ? $checkoutUrl : null,
        ];
    }

    private function createLemonSqueezyCheckout(Organization $organization, Plan $targetPlan, User $actor): string
    {
        $apiKey = (string) config('remitward.billing.lemonsqueezy.api_key', '');
        $storeId = (string) config('remitward.billing.lemonsqueezy.store_id', '');
        $variantId = (string) config("remitward.billing.lemonsqueezy.variant_ids.{$targetPlan->code}", '');

        if ($apiKey === '' || $storeId === '' || $variantId === '') {
            throw new DomainException("Lemon Squeezy variant ID is not configured for plan '{$targetPlan->code}'.");
        }

        $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');

        $response = Http::timeout(12)
            ->withToken($apiKey)
            ->accept('application/vnd.api+json')
            ->contentType('application/vnd.api+json')
            ->post('https://api.lemonsqueezy.com/v1/checkouts', [
                'data' => [
                    'type' => 'checkouts',
                    'attributes' => [
                        'checkout_data' => [
                            'email' => $actor->email,
                            'name' => $actor->name,
                            'custom' => [
                                'organization_id' => (string) $organization->id,
                                'plan_code' => $targetPlan->code,
                            ],
                        ],
                        'product_options' => [
                            'redirect_url' => "{$frontendUrl}/billing?checkout=success",
                        ],
                    ],
                    'relationships' => [
                        'store' => ['data' => ['type' => 'stores', 'id' => $storeId]],
                        'variant' => ['data' => ['type' => 'variants', 'id' => $variantId]],
                    ],
                ],
            ]);

        $checkoutUrl = $response->json('data.attributes.url');

        if (! $response->successful() || ! is_string($checkoutUrl) || $checkoutUrl === '') {
            throw new DomainException('Unable to create Lemon Squeezy checkout session. Please try again.');
        }

        return $checkoutUrl;
    }
}
