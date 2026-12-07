<?php

declare(strict_types=1);

use App\Domains\Audit\Models\AuditLog;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\AuditActorType;
use App\Support\Enums\OrganizationRole;
use App\Support\Tenancy\TenantContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

test('requesting an organization the user does not belong to returns 404 to prevent ID enumeration', function (): void {
    $userA = User::factory()->create();
    $orgA = Organization::query()->create(['name' => 'Alpha Co', 'slug' => 'alpha-co']);
    $orgB = Organization::query()->create(['name' => 'Beta Co', 'slug' => 'beta-co']);

    $orgA->users()->attach($userA->id, ['role' => OrganizationRole::Owner->value]);

    Sanctum::actingAs($userA);

    $this->withHeader('X-Organization-Id', (string) $orgA->id)
        ->getJson('/api/v1/organization')
        ->assertOk()
        ->assertJsonPath('organization.id', $orgA->id);

    $this->withHeader('X-Organization-Id', (string) $orgB->id)
        ->getJson('/api/v1/organization')
        ->assertNotFound();
});

test('missing or malformed X-Organization-Id header returns 400', function (): void {
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    $this->getJson('/api/v1/organization')->assertBadRequest();
    $this->withHeader('X-Organization-Id', 'abc')->getJson('/api/v1/organization')->assertBadRequest();
});

test('global organization scope isolates tenant-owned models', function (): void {
    $orgA = Organization::query()->create(['name' => 'Alpha Co', 'slug' => 'alpha-co']);
    $orgB = Organization::query()->create(['name' => 'Beta Co', 'slug' => 'beta-co']);

    AuditLog::query()->create([
        'organization_id' => $orgA->id,
        'actor_type' => AuditActorType::System,
        'action' => 'alpha.event',
        'entity_type' => 'organization',
        'entity_id' => $orgA->id,
    ]);

    AuditLog::query()->create([
        'organization_id' => $orgB->id,
        'actor_type' => AuditActorType::System,
        'action' => 'beta.event',
        'entity_type' => 'organization',
        'entity_id' => $orgB->id,
    ]);

    app(TenantContext::class)->set($orgA, OrganizationRole::Owner);

    $actions = AuditLog::query()->pluck('action')->all();

    expect($actions)->toBe(['alpha.event']);
});
