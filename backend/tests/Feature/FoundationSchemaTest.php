<?php

declare(strict_types=1);

use App\Domains\Audit\Models\AuditLog;
use App\Domains\Billing\Models\Plan;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\AuditActorType;
use App\Support\Enums\OrganizationRole;
use App\Support\Enums\Permission;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('plan seeder is idempotent and seeds public plus custom tiers', function (): void {
    $this->seed(PlanSeeder::class);
    $this->seed(PlanSeeder::class);

    expect(Plan::query()->count())->toBe(5)
        ->and(Plan::query()->where('is_public', true)->count())->toBe(4)
        ->and(Plan::query()->where('code', 'custom')->value('is_public'))->toBeFalse();
});

test('user permissions resolve strictly per organization membership', function (): void {
    $user = User::factory()->create();
    $orgA = Organization::query()->create(['name' => 'Alpha Studio', 'slug' => 'alpha-studio']);
    $orgB = Organization::query()->create(['name' => 'Beta Digital', 'slug' => 'beta-digital']);

    $orgA->users()->attach($user->id, ['role' => OrganizationRole::Owner->value]);
    $orgB->users()->attach($user->id, ['role' => OrganizationRole::ReadOnly->value]);

    expect($user->hasPermission($orgA, Permission::BillingManage))->toBeTrue()
        ->and($user->hasPermission($orgB, Permission::BillingManage))->toBeFalse()
        ->and($user->hasPermission($orgB, Permission::DashboardView))->toBeTrue();
});

test('audit logs are immutable once created', function (): void {
    $org = Organization::query()->create(['name' => 'Gamma Agency', 'slug' => 'gamma-agency']);

    $log = AuditLog::query()->create([
        'organization_id' => $org->id,
        'actor_type' => AuditActorType::System,
        'action' => 'organization.created',
        'entity_type' => 'organization',
        'entity_id' => $org->id,
    ]);

    expect(fn () => $log->update(['action' => 'tampered']))->toThrow(LogicException::class)
        ->and(fn () => $log->delete())->toThrow(LogicException::class);
});
