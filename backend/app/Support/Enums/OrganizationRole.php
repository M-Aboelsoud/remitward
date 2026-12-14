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

    public function label(): string
    {
        return match ($this) {
            self::Owner => 'Owner',
            self::Admin => 'Admin',
            self::Finance => 'Finance',
            self::ReadOnly => 'Read-Only',
        };
    }

    public function description(): string
    {
        return match ($this) {
            self::Owner => 'Full workspace control including billing, subscriptions, and workspace deletion.',
            self::Admin => 'Manages team access, branding/IBAN settings, and collection cadence rules alongside finance ops.',
            self::Finance => 'Day-to-day AR operator: invoices, CSV imports, payment ledger, promises, disputes, and AI approvals.',
            self::ReadOnly => 'Auditor and executive visibility across dashboards, statements, and the audit log with zero write access.',
        };
    }

    /**
     * Structured role capability matrix for the Team & RBAC UI.
     *
     * @return list<array{
     *     role: string,
     *     label: string,
     *     description: string,
     *     permissions: list<array{code: string, label: string, group: string}>
     * }>
     */
    public static function matrix(): array
    {
        return array_map(static fn (self $role): array => [
            'role' => $role->value,
            'label' => $role->label(),
            'description' => $role->description(),
            'permissions' => array_map(static fn (Permission $p): array => [
                'code' => $p->value,
                'label' => $p->label(),
                'group' => $p->group(),
            ], $role->permissions()),
        ], self::cases());
    }
}
