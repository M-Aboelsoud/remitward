<?php

declare(strict_types=1);

namespace App\Support\Enums;

/**
 * Four-tier RBAC roles assigned per user per organization.
 */
enum OrganizationRole: string
{
    case Owner = 'owner';
    case Admin = 'admin';
    case Finance = 'finance';
    case ReadOnly = 'read_only';

    /**
     * Return the full capability list granted to this role.
     *
     * @return list<Permission>
     */
    public function permissions(): array
    {
        $readOnly = [
            Permission::DashboardView,
            Permission::CustomersView,
            Permission::InvoicesView,
            Permission::AuditView,
        ];

        $finance = [
            ...$readOnly,
            Permission::CustomersWrite,
            Permission::InvoicesWrite,
            Permission::InvoicesImport,
            Permission::PaymentsRecord,
            Permission::PaymentsReverse,
            Permission::CollectionsApprove,
            Permission::CollectionsSend,
            Permission::DisputesManage,
        ];

        $admin = [
            ...$finance,
            Permission::OrgSettingsWrite,
            Permission::TeamManage,
            Permission::IntegrationsManage,
            Permission::CollectionsRulesWrite,
        ];

        return match ($this) {
            self::ReadOnly => $readOnly,
            self::Finance => $finance,
            self::Admin => $admin,
            self::Owner => [
                ...$admin,
                Permission::OrgDelete,
                Permission::BillingManage,
            ],
        };
    }

    public function hasPermission(Permission $permission): bool
    {
        return in_array($permission, $this->permissions(), true);
    }
}
