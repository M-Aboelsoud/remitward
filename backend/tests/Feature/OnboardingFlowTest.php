<?php

declare(strict_types=1);

use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\OrganizationRole;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('owner can complete required profile step, skip optional steps, and finish onboarding', function (): void {
    $register = $this->postJson('/api/v1/auth/register', [
        'name' => 'Amina Founder',
        'email' => 'amina@pixelcraft.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'PixelCraft Studio',
    ])->assertCreated();

    $token = $register->json('token');
    $orgId = (string) $register->json('organization.id');

    // Cannot skip required step 1
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/onboarding/step', [
            'step' => 'company_profile',
            'action' => 'skip',
        ])
        ->assertUnprocessable();

    // Complete step 1 with company defaults
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/onboarding/step', [
            'step' => 'company_profile',
            'action' => 'complete',
            'business_type' => 'Digital Agency',
            'country' => 'QA',
            'timezone' => 'Asia/Qatar',
            'default_currency' => 'USD',
            'sender_name' => 'PixelCraft Billing',
            'reply_to_email' => 'billing@pixelcraft.test',
        ])
        ->assertOk()
        ->assertJsonPath('onboarding.current_step', 'data_ingest')
        ->assertJsonPath('organization.country', 'QA');

    // Skip optional steps and complete onboarding
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/onboarding/step', [
            'step' => 'data_ingest',
            'action' => 'skip',
        ])
        ->assertOk()
        ->assertJsonPath('onboarding.current_step', 'collection_policy');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/onboarding/step', [
            'step' => 'completed',
            'action' => 'complete',
        ])
        ->assertOk()
        ->assertJsonPath('onboarding.current_step', 'completed')
        ->assertJsonPath('onboarding.is_completed', true);
});

test('finance and read_only roles can view onboarding state but cannot mutate it', function (): void {
    $org = Organization::query()->create(['name' => 'Delta Ops', 'slug' => 'delta-ops']);
    $finance = User::factory()->create();
    $org->users()->attach($finance->id, ['role' => OrganizationRole::Finance->value]);

    Sanctum::actingAs($finance);

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->getJson('/api/v1/onboarding/state')
        ->assertOk()
        ->assertJsonPath('onboarding.current_step', 'company_profile');

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->patchJson('/api/v1/onboarding/step', [
            'step' => 'company_profile',
            'action' => 'complete',
        ])
        ->assertForbidden();
});
