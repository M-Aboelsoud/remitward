<?php

declare(strict_types=1);

namespace App\Domains\Billing\Services;

use App\Domains\Billing\Models\OrganizationEntitlementOverride;
use App\Domains\Billing\Models\Plan;
use App\Domains\Organizations\Models\Organization;
use Illuminate\Support\Carbon;

/**
 * Resolves effective feature flags and usage limits per organization.
 * Active per-organization overrides always supersede the active plan baseline,
 * enabling bespoke enterprise tiers without branching business logic.
 */
final class EntitlementService
{
    /**
     * Return the complete merged entitlement map for an organization.
     *
     * @return array<string, mixed>
     */
    public function all(Organization $organization): array
    {
        $subscription = $organization->activeSubscription()->with('plan')->first();
        /** @var Plan|null $plan */
        $plan = $subscription?->plan;

        $resolved = $plan !== null ? $plan->entitlements_json : [];

        $overrides = $organization->entitlementOverrides()->get();

        foreach ($overrides as $override) {
            if (! $override->isActive()) {
                continue;
            }

            $resolved[$override->feature_key] = array_key_exists('value', $override->value_json)
                ? $override->value_json['value']
                : $override->value_json;
        }

        return $resolved;
    }

    public function get(Organization $organization, string $key, mixed $default = null): mixed
    {
        $all = $this->all($organization);

        return array_key_exists($key, $all) ? $all[$key] : $default;
    }

    public function setOverride(
        Organization $organization,
        string $featureKey,
        mixed $value,
        ?string $reason = null,
        ?Carbon $expiresAt = null,
        ?int $createdByUserId = null,
    ): OrganizationEntitlementOverride {
        return OrganizationEntitlementOverride::query()->updateOrCreate(
            [
                'organization_id' => $organization->id,
                'feature_key' => $featureKey,
            ],
            [
                'value_json' => ['value' => $value],
                'reason' => $reason,
                'expires_at' => $expiresAt,
                'created_by_user_id' => $createdByUserId,
            ]
        );
    }
}
