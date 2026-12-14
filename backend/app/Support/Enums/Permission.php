<?php

declare(strict_types=1);

namespace App\Support\Enums;

/**
 * Capability-based permissions enforced across Laravel Policies and API endpoints.
 * Roles map to bundles of these permissions so authorization logic never checks role names directly.
 */
enum Permission: string
{
    // Owner-only governance & billing
    case OrgDelete = 'org.delete';
    case BillingManage = 'billing.manage';

    // Administrative configuration
    case OrgSettingsWrite = 'org.settings.write';
    case TeamManage = 'team.manage';
    case IntegrationsManage = 'integrations.manage';
    case CollectionsRulesWrite = 'collections.rules.write';

    // Finance & collections operations
    case CustomersWrite = 'customers.write';
    case InvoicesWrite = 'invoices.write';
    case InvoicesImport = 'invoices.import';
    case PaymentsRecord = 'payments.record';
    case PaymentsReverse = 'payments.reverse';
    case CollectionsApprove = 'collections.approve';
    case CollectionsSend = 'collections.send';
    case DisputesManage = 'disputes.manage';

    // Read-only visibility
    case DashboardView = 'dashboard.view';
    case CustomersView = 'customers.view';
    case InvoicesView = 'invoices.view';
    case AuditView = 'audit.view';

    public function label(): string
    {
        return match ($this) {
            self::OrgDelete => 'Delete workspace',
            self::BillingManage => 'Manage billing & subscription',
            self::OrgSettingsWrite => 'Edit workspace profile, logo & IBAN',
            self::TeamManage => 'Invite, edit roles & remove teammates',
            self::IntegrationsManage => 'Manage API keys & integrations',
            self::CollectionsRulesWrite => 'Configure cadence rules & guardrails',
            self::CustomersWrite => 'Create & edit customers / pause collections',
            self::InvoicesWrite => 'Create & edit invoices',
            self::InvoicesImport => 'Import & rollback CSV batches',
            self::PaymentsRecord => 'Record payment receipts',
            self::PaymentsReverse => 'Post payment reversals',
            self::CollectionsApprove => 'Generate/edit AI drafts & classify replies',
            self::CollectionsSend => 'Approve & send collection emails',
            self::DisputesManage => 'Open & resolve billing disputes',
            self::DashboardView => 'View Command Center & reports',
            self::CustomersView => 'View customers',
            self::InvoicesView => 'View invoices, ledger & statements',
            self::AuditView => 'View immutable audit log',
        };
    }

    public function group(): string
    {
        return match ($this) {
            self::OrgDelete, self::BillingManage => 'Ownership & Billing',
            self::OrgSettingsWrite, self::TeamManage, self::IntegrationsManage, self::CollectionsRulesWrite => 'Administration',
            self::CustomersWrite, self::InvoicesWrite, self::InvoicesImport, self::PaymentsRecord, self::PaymentsReverse, self::CollectionsApprove, self::CollectionsSend, self::DisputesManage => 'Finance & Collections',
            self::DashboardView, self::CustomersView, self::InvoicesView, self::AuditView => 'Visibility & Reporting',
        };
    }
}
