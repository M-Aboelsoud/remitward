<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\Admin\AdminOrganizationController;
use App\Http\Controllers\Api\V1\Admin\AdminOverviewController;
use App\Http\Controllers\Api\V1\Admin\AdminTicketController;
use App\Http\Controllers\Api\V1\Admin\AdminUserController;
use App\Http\Controllers\Api\V1\AiCollectionsController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BillingController;
use App\Http\Controllers\Api\V1\BillingWebhookController;
use App\Http\Controllers\Api\V1\CollectionRuleController;
use App\Http\Controllers\Api\V1\CollectionTaskController;
use App\Http\Controllers\Api\V1\ContactController;
use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\DisputeController;
use App\Http\Controllers\Api\V1\ImportController;
use App\Http\Controllers\Api\V1\InvoiceController;
use App\Http\Controllers\Api\V1\OnboardingController;
use App\Http\Controllers\Api\V1\OrganizationController;
use App\Http\Controllers\Api\V1\ProfileController;
use App\Http\Controllers\Api\V1\PromiseController;
use App\Http\Controllers\Api\V1\ReportsController;
use App\Http\Controllers\Api\V1\ResendWebhookController;
use App\Http\Controllers\Api\V1\SupportTicketController;
use App\Http\Controllers\Api\V1\TeamController;
use App\Http\Controllers\Api\V1\WorkspaceSettingsController;
use App\Support\Enums\Permission;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Public auth & pricing endpoints
    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/billing/plans', [BillingController::class, 'plans']);

    Route::post('/webhooks/billing/{provider}', [BillingWebhookController::class, 'handle'])
        ->middleware('throttle:60,1');

    // Password Recovery & Email Verification
    Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword'])
        ->middleware('throttle:5,10');
    Route::post('/auth/reset-password', [AuthController::class, 'resetPassword'])
        ->middleware('throttle:10,10');
    Route::post('/auth/verify-email', [AuthController::class, 'verifyEmail'])
        ->middleware('throttle:20,10');

    // Public Contact Desk (Anti-Spam Throttled)
    Route::post('/contact', [ContactController::class, 'submit'])
        ->middleware('throttle:5,10');

    // Public Team Invitation Preview & Onboarding
    Route::get('/invitations/preview', [TeamController::class, 'previewInvitation'])
        ->middleware('throttle:30,1');
    Route::post('/invitations/accept-new', [TeamController::class, 'acceptInvitationNewUser'])
        ->middleware('throttle:15,1');

    // Public signed webhook endpoint (outside auth:sanctum)
    Route::post('/webhooks/resend', [ResendWebhookController::class, 'handle']);

    // Authenticated (user-level, no active org required)
    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/invitations/accept', [TeamController::class, 'acceptInvitation']);

        Route::post('/auth/verification/resend', [AuthController::class, 'resendVerification'])
            ->middleware('throttle:5,10');
        Route::post('/organizations', [AuthController::class, 'createOrganization']);
        Route::post('/organizations/{organizationId}/leave', [AuthController::class, 'leaveOrganization']);

        Route::get('/profile', [ProfileController::class, 'show']);
        Route::patch('/profile', [ProfileController::class, 'update']);
        Route::post('/profile/avatar', [ProfileController::class, 'uploadAvatar']);
        Route::delete('/profile/avatar', [ProfileController::class, 'deleteAvatar']);
        Route::put('/profile/password', [ProfileController::class, 'updatePassword']);

        // Authenticated Customer Support Tickets
        Route::get('/support/tickets', [SupportTicketController::class, 'index']);
        Route::post('/support/tickets', [SupportTicketController::class, 'store'])
            ->middleware('throttle:3,15');
        Route::get('/support/tickets/{ticketId}', [SupportTicketController::class, 'show']);
        Route::post('/support/tickets/{ticketId}/replies', [SupportTicketController::class, 'reply'])
            ->middleware('throttle:10,5');
        Route::post('/support/tickets/{ticketId}/close', [SupportTicketController::class, 'close'])
            ->middleware('throttle:10,5');
    });

    // Isolated Platform Super-Admin Portal
    Route::middleware(['auth:sanctum', 'super_admin'])->prefix('admin')->group(function (): void {
        Route::get('/overview', [AdminOverviewController::class, 'summary']);

        // User Support Tools
        Route::get('/users', [AdminUserController::class, 'index']);
        Route::post('/users/{userId}/force-password-reset', [AdminUserController::class, 'forcePasswordReset']);
        Route::post('/users/{userId}/verify-email', [AdminUserController::class, 'verifyEmail']);
        Route::patch('/users/{userId}/email', [AdminUserController::class, 'updateEmail']);
        Route::post('/users/{userId}/revoke-sessions', [AdminUserController::class, 'revokeSessions']);
        Route::post('/users/{userId}/toggle-suspend', [AdminUserController::class, 'toggleSuspend']);

        // Workspace / Billing / Membership Intervention & Impersonation
        Route::get('/organizations', [AdminOrganizationController::class, 'index']);
        Route::get('/organizations/{organizationId}', [AdminOrganizationController::class, 'show']);
        Route::post('/organizations/{organizationId}/plan', [AdminOrganizationController::class, 'updatePlan']);
        Route::post('/organizations/{organizationId}/overrides', [AdminOrganizationController::class, 'setOverride']);
        Route::delete('/organizations/{organizationId}/overrides/{overrideId}', [AdminOrganizationController::class, 'deleteOverride']);
        Route::post('/organizations/{organizationId}/members', [AdminOrganizationController::class, 'addOrUpdateMember']);
        Route::delete('/organizations/{organizationId}/members/{userId}', [AdminOrganizationController::class, 'removeMember']);
        Route::post('/organizations/{organizationId}/toggle-suspend', [AdminOrganizationController::class, 'toggleSuspend']);
        Route::post('/organizations/{organizationId}/restore', [AdminOrganizationController::class, 'restore']);
        Route::post('/organizations/{organizationId}/impersonate', [AdminOrganizationController::class, 'impersonate']);

        // Support Ticket Desk
        Route::get('/tickets', [AdminTicketController::class, 'index']);
        Route::get('/tickets/{ticketId}', [AdminTicketController::class, 'show']);
        Route::patch('/tickets/{ticketId}', [AdminTicketController::class, 'update']);
        Route::post('/tickets/{ticketId}/replies', [AdminTicketController::class, 'reply']);
    });

    // Tenant-scoped authenticated routes (requires X-Organization-Id)
    Route::middleware(['auth:sanctum', 'tenant'])->group(function (): void {
        Route::get('/organization', [OrganizationController::class, 'show'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::patch('/organization', [OrganizationController::class, 'update'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        Route::get('/billing/entitlements', [BillingController::class, 'entitlements'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::get('/onboarding/state', [OnboardingController::class, 'state'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::patch('/onboarding/step', [OnboardingController::class, 'updateStep'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        Route::get('/team', [TeamController::class, 'index'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::post('/team/invitations', [TeamController::class, 'invite'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::patch('/team/members/{userId}/role', [TeamController::class, 'updateRole'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::delete('/team/members/{userId}', [TeamController::class, 'removeMember'])
            ->middleware('permission:'.Permission::TeamManage->value);

        // Subscription Checkout, Portal & Cancellation (Owner-Only)
        Route::post('/billing/checkout', [BillingController::class, 'checkout'])
            ->middleware('permission:'.Permission::BillingManage->value);
        Route::post('/billing/portal', [BillingController::class, 'portal'])
            ->middleware('permission:'.Permission::BillingManage->value);
        Route::post('/billing/cancel', [BillingController::class, 'cancel'])
            ->middleware('permission:'.Permission::BillingManage->value);

        // Private Payment Receipt Download
        Route::get('/payments/{paymentId}/receipt', [InvoiceController::class, 'downloadReceipt'])
            ->middleware('permission:'.Permission::InvoicesView->value);

        // Owner Self-Serve Workspace Soft-Delete
        Route::delete('/settings/workspace', [WorkspaceSettingsController::class, 'destroy'])
            ->middleware('permission:'.Permission::OrgDelete->value);

        // AR Command Center Analytics
        Route::get('/dashboard/summary', [DashboardController::class, 'summary'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::delete('/team/invitations/{invitationId}', [TeamController::class, 'revokeInvitation'])
            ->middleware('permission:'.Permission::TeamManage->value);
        Route::post('/team/invitations/{invitationId}/resend', [TeamController::class, 'resendInvitation'])
            ->middleware('permission:'.Permission::TeamManage->value);

        // Workspace Settings & Branding
        Route::get('/settings/workspace', [WorkspaceSettingsController::class, 'show'])
            ->middleware('permission:'.Permission::DashboardView->value);
        Route::patch('/settings/workspace', [WorkspaceSettingsController::class, 'update'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);
        Route::post('/settings/workspace/logo', [WorkspaceSettingsController::class, 'uploadLogo'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);
        Route::delete('/settings/workspace/logo', [WorkspaceSettingsController::class, 'deleteLogo'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        // Full Filterable Audit Trail
        Route::get('/audit-logs', [AuditLogController::class, 'index'])
            ->middleware('permission:'.Permission::AuditView->value);

        // Historical Reports, Customer Statements & CSV Export
        Route::get('/reports/monthly-summary', [ReportsController::class, 'monthlySummary'])
            ->middleware('permission:'.Permission::DashboardView->value);
        Route::get('/reports/customers/{customerId}/statement', [ReportsController::class, 'customerStatement'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::get('/reports/export/aging-csv', [ReportsController::class, 'exportAgingCsv'])
            ->middleware('permission:'.Permission::InvoicesView->value);

        // Collections Cadence & Task Queue
        Route::get('/collections/rules', [CollectionRuleController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/collections/rules', [CollectionRuleController::class, 'store'])
            ->middleware('permission:'.Permission::CollectionsRulesWrite->value);
        Route::patch('/collections/rules/{ruleId}', [CollectionRuleController::class, 'update'])
            ->middleware('permission:'.Permission::CollectionsRulesWrite->value);
        Route::delete('/collections/rules/{ruleId}', [CollectionRuleController::class, 'destroy'])
            ->middleware('permission:'.Permission::CollectionsRulesWrite->value);

        Route::get('/collections/tasks', [CollectionTaskController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/collections/run', [CollectionTaskController::class, 'runScheduler'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);
        Route::post('/collections/tasks/{taskId}/skip', [CollectionTaskController::class, 'skip'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);

        // Payment Promises
        Route::get('/promises', [PromiseController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/invoices/{invoiceId}/promises', [PromiseController::class, 'store'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);
        Route::patch('/promises/{promiseId}', [PromiseController::class, 'updateStatus'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);

        // Disputes
        Route::get('/disputes', [DisputeController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/invoices/{invoiceId}/disputes', [DisputeController::class, 'store'])
            ->middleware('permission:'.Permission::DisputesManage->value);
        Route::post('/disputes/{disputeId}/resolve', [DisputeController::class, 'resolve'])
            ->middleware('permission:'.Permission::DisputesManage->value);

        // Customers
        Route::get('/customers', [CustomerController::class, 'index'])
            ->middleware('permission:'.Permission::CustomersView->value);
        Route::post('/customers', [CustomerController::class, 'store'])
            ->middleware('permission:'.Permission::CustomersWrite->value);
        Route::get('/customers/{customerId}', [CustomerController::class, 'show'])
            ->middleware('permission:'.Permission::CustomersView->value);
        Route::patch('/customers/{customerId}', [CustomerController::class, 'update'])
            ->middleware('permission:'.Permission::CustomersWrite->value);
        Route::post('/customers/{customerId}/toggle-pause', [CustomerController::class, 'togglePause'])
            ->middleware('permission:'.Permission::CustomersWrite->value);
        Route::delete('/customers/{customerId}', [CustomerController::class, 'destroy'])
            ->middleware('permission:'.Permission::CustomersWrite->value);

        // Invoices & Append-Only Payment Ledger
        Route::get('/invoices', [InvoiceController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/invoices', [InvoiceController::class, 'store'])
            ->middleware('permission:'.Permission::InvoicesWrite->value);
        Route::get('/invoices/{invoiceId}', [InvoiceController::class, 'show'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::patch('/invoices/{invoiceId}', [InvoiceController::class, 'update'])
            ->middleware('permission:'.Permission::InvoicesWrite->value);
        Route::post('/invoices/{invoiceId}/payments', [InvoiceController::class, 'recordPayment'])
            ->middleware('permission:'.Permission::PaymentsRecord->value);
        Route::post('/payments/{paymentId}/reverse', [InvoiceController::class, 'reversePayment'])
            ->middleware('permission:'.Permission::PaymentsReverse->value);

        // AI Drafting, Approval Dispatch, Reply Classification & Email Timeline
        Route::get('/ai/usage', [AiCollectionsController::class, 'usage'])
            ->middleware('permission:'.Permission::DashboardView->value);
        Route::post('/collections/tasks/draft-batch', [AiCollectionsController::class, 'generateBatchDrafts'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);
        Route::post('/collections/tasks/{taskId}/draft', [AiCollectionsController::class, 'generateDraft'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);
        Route::patch('/collections/tasks/{taskId}/draft', [AiCollectionsController::class, 'updateDraft'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);
        Route::post('/collections/tasks/{taskId}/approve-send', [AiCollectionsController::class, 'approveAndSend'])
            ->middleware('permission:'.Permission::CollectionsSend->value);
        Route::get('/invoices/{invoiceId}/messages', [AiCollectionsController::class, 'invoiceMessages'])
            ->middleware('permission:'.Permission::InvoicesView->value);
        Route::post('/invoices/{invoiceId}/replies/classify', [AiCollectionsController::class, 'classifyReply'])
            ->middleware('permission:'.Permission::CollectionsApprove->value);

        // Sample Workspace Sandbox
        Route::post('/onboarding/sample-data', [OnboardingController::class, 'loadSampleData'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);
        Route::delete('/onboarding/sample-data', [OnboardingController::class, 'clearSampleData'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        // Smart CSV Invoice Importer
        Route::get('/imports', [ImportController::class, 'index'])
            ->middleware('permission:'.Permission::InvoicesImport->value);
        Route::post('/imports/upload', [ImportController::class, 'upload'])
            ->middleware('permission:'.Permission::InvoicesImport->value);
        Route::post('/imports/{batchId}/preview', [ImportController::class, 'preview'])
            ->middleware('permission:'.Permission::InvoicesImport->value);
        Route::post('/imports/{batchId}/commit', [ImportController::class, 'commit'])
            ->middleware('permission:'.Permission::InvoicesImport->value);
        Route::post('/imports/{batchId}/revert', [ImportController::class, 'revert'])
            ->middleware('permission:'.Permission::InvoicesImport->value);
    });
});
