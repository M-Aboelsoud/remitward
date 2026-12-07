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

test('register creates user, organization, owner membership, and starter trial subscription', function (): void {
    $response = $this->postJson('/api/v1/auth/register', [
        'name' => 'Founder User',
        'email' => 'founder@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Northstar Digital',
        'timezone' => 'Asia/Qatar',
        'default_currency' => 'USD',
    ]);

    $response->assertCreated()
        ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email'], 'organization' => ['id', 'slug', 'role', 'permissions']])
        ->assertJsonPath('organization.role', 'owner');

    $orgId = $response->json('organization.id');
    $token = $response->json('token');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/billing/entitlements')
        ->assertOk()
        ->assertJsonPath('subscription.plan_code', 'starter')
        ->assertJsonPath('entitlements.max_active_invoices', 50);
});

test('4-tier RBAC enforces settings and team permissions strictly', function (): void {
    $org = Organization::query()->create(['name' => 'Studio X', 'slug' => 'studio-x']);

    $owner = User::factory()->create();
    $admin = User::factory()->create();
    $finance = User::factory()->create();
    $readOnly = User::factory()->create();

    $org->users()->attach($owner->id, ['role' => OrganizationRole::Owner->value]);
    $org->users()->attach($admin->id, ['role' => OrganizationRole::Admin->value]);
    $org->users()->attach($finance->id, ['role' => OrganizationRole::Finance->value]);
    $org->users()->attach($readOnly->id, ['role' => OrganizationRole::ReadOnly->value]);

    // Finance & ReadOnly can view org, but cannot edit org settings or manage team
    foreach ([$finance, $readOnly] as $restrictedUser) {
        Sanctum::actingAs($restrictedUser);

        $this->withHeader('X-Organization-Id', (string) $org->id)
            ->getJson('/api/v1/organization')
            ->assertOk();

        $this->withHeader('X-Organization-Id', (string) $org->id)
            ->patchJson('/api/v1/organization', ['name' => 'Hacked Name'])
            ->assertForbidden();

        $this->withHeader('X-Organization-Id', (string) $org->id)
            ->getJson('/api/v1/team')
            ->assertForbidden();
    }

    // Admin can update org settings and view team, but cannot demote or remove an Owner
    Sanctum::actingAs($admin);

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->patchJson('/api/v1/organization', ['name' => 'Studio X Updated'])
        ->assertOk()
        ->assertJsonPath('organization.name', 'Studio X Updated');

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->patchJson("/api/v1/team/members/{$owner->id}/role", ['role' => 'admin'])
        ->assertForbidden();

    // Sole Owner cannot demote or remove themselves
    Sanctum::actingAs($owner);

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->patchJson("/api/v1/team/members/{$owner->id}/role", ['role' => 'admin'])
        ->assertUnprocessable();

    $this->withHeader('X-Organization-Id', (string) $org->id)
        ->deleteJson("/api/v1/team/members/{$owner->id}")
        ->assertUnprocessable();
});

test('owner can invite a teammate who can accept the invitation with a matching email', function (): void {
    $register = $this->postJson('/api/v1/auth/register', [
        'name' => 'Owner One',
        'email' => 'owner@studio.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Orbit Agency',
    ])->assertCreated();

    $orgId = $register->json('organization.id');
    $ownerToken = $register->json('token');

    $inviteResponse = $this->withToken($ownerToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'finance@studio.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    $inviteToken = $inviteResponse->json('invitation.invite_token');

    $teammate = User::factory()->create(['email' => 'finance@studio.test']);
    Sanctum::actingAs($teammate);

    $this->postJson('/api/v1/invitations/accept', ['token' => $inviteToken])
        ->assertOk()
        ->assertJsonPath('organization.id', $orgId)
        ->assertJsonPath('organization.role', 'finance');

    expect($teammate->roleIn(Organization::query()->findOrFail($orgId)))->toBe(OrganizationRole::Finance);
});
