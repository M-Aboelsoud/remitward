<?php

declare(strict_types=1);

use App\Support\Enums\OrganizationRole;
use App\Support\Enums\Permission;

test('owner holds every defined permission', function (): void {
    foreach (Permission::cases() as $permission) {
        expect(OrganizationRole::Owner->hasPermission($permission))->toBeTrue();
    }
});

test('admin cannot manage billing or delete organization', function (): void {
    expect(OrganizationRole::Admin->hasPermission(Permission::TeamManage))->toBeTrue()
        ->and(OrganizationRole::Admin->hasPermission(Permission::CollectionsRulesWrite))->toBeTrue()
        ->and(OrganizationRole::Admin->hasPermission(Permission::BillingManage))->toBeFalse()
        ->and(OrganizationRole::Admin->hasPermission(Permission::OrgDelete))->toBeFalse();
});

test('finance can operate invoices and collections but cannot manage team or rules', function (): void {
    expect(OrganizationRole::Finance->hasPermission(Permission::InvoicesWrite))->toBeTrue()
        ->and(OrganizationRole::Finance->hasPermission(Permission::PaymentsRecord))->toBeTrue()
        ->and(OrganizationRole::Finance->hasPermission(Permission::CollectionsApprove))->toBeTrue()
        ->and(OrganizationRole::Finance->hasPermission(Permission::TeamManage))->toBeFalse()
        ->and(OrganizationRole::Finance->hasPermission(Permission::CollectionsRulesWrite))->toBeFalse();
});

test('read_only can only view operational data', function (): void {
    expect(OrganizationRole::ReadOnly->hasPermission(Permission::DashboardView))->toBeTrue()
        ->and(OrganizationRole::ReadOnly->hasPermission(Permission::AuditView))->toBeTrue()
        ->and(OrganizationRole::ReadOnly->hasPermission(Permission::InvoicesWrite))->toBeFalse()
        ->and(OrganizationRole::ReadOnly->hasPermission(Permission::CollectionsApprove))->toBeFalse();
});
