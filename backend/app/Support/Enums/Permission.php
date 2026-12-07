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
}
