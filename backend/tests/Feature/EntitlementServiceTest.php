<?php

declare(strict_types=1);

use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Models\Subscription;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\SubscriptionStatus;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('organization entitlement overrides supersede plan baseline and honor expiration', function (): void {
    $this->seed(PlanSeeder::class);

    $starter = Plan::query()->where('code', 'starter')->firstOrFail();
    $org = Organization::query()->create(['name' => 'Custom Client LLC', 'slug' => 'custom-client-llc']);

    Subscription::query()->create([
        'organization_id' => $org->id,
        'plan_id' => $starter->id,
        'status' => SubscriptionStatus::Active,
        'billing_period' => 'monthly',
        'provider' => 'manual',
    ]);

    $service = app(EntitlementService::class);

    expect($service->get($org, 'max_active_invoices'))->toBe(50)
        ->and($service->get($org, 'custom_erp_sync', false))->toBeFalse();

    // Active overrides supersede plan defaults
    $service->setOverride($org, 'max_active_invoices', 2500, 'Negotiated enterprise pilot');
    $service->setOverride($org, 'custom_erp_sync', true, 'Bespoke connector enabled');

    // Expired override is ignored
    $service->setOverride($org, 'api_access', true, 'Expired promo', now()->subDay());

    expect($service->get($org, 'max_active_invoices'))->toBe(2500)
        ->and($service->get($org, 'custom_erp_sync'))->toBeTrue()
        ->and($service->get($org, 'api_access'))->toBeFalse();
});
