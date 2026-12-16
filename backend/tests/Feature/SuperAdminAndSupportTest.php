<?php

declare(strict_types=1);

use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('non-super-admin users are blocked from admin endpoints with 403', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Regular Founder',
        'email' => 'regular@pr10.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Regular Corp',
    ])->assertCreated();

    $this->withToken((string) $reg->json('token'))
        ->getJson('/api/v1/admin/overview')
        ->assertForbidden();
});

test('super-admin can resolve user issues: force password reset, verify email, update email, and suspend', function (): void {
    $adminReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Platform Founder',
        'email' => 'boss@pr10.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'RemitWard HQ',
    ])->assertCreated();

    User::query()->where('email', 'boss@pr10.test')->update(['is_super_admin' => true]);
    $adminToken = (string) $adminReg->json('token');

    $custReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Struggling User',
        'email' => 'typo.user@pr10.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Client Co',
    ])->assertCreated();

    $custId = (int) $custReg->json('user.id');
    $custToken = (string) $custReg->json('token');

    // Search finds account email
    $this->withToken($adminToken)
        ->getJson('/api/v1/admin/users?search=typo.user')
        ->assertOk()
        ->assertJsonPath('users.0.email', 'typo.user@pr10.test');

    // Fix typo email & verify
    $this->withToken($adminToken)
        ->patchJson("/api/v1/admin/users/{$custId}/email", [
            'email' => 'fixed.user@pr10.test',
            'mark_verified' => true,
            'reason' => 'Customer confirmed domain typo via ticket',
        ])
        ->assertOk();

    // Force password reset revokes customer's existing token
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/users/{$custId}/force-password-reset", [
            'reason' => 'Suspected compromised laptop',
        ])
        ->assertOk()
        ->assertJsonStructure(['message', 'reset_url']);

    $this->app['auth']->forgetGuards();
    $this->withToken($custToken)->getJson('/api/v1/auth/me')->assertUnauthorized();

    $this->postJson('/api/v1/auth/login', [
        'email' => 'fixed.user@pr10.test',
        'password' => 'StrongPass123!',
    ])->assertForbidden()->assertJsonPath('code', 'password_reset_required');

    // Suspend blocks login
    $this->app['auth']->forgetGuards();
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/users/{$custId}/toggle-suspend", [
            'reason' => 'Spam abuse investigation',
        ])
        ->assertOk()
        ->assertJsonPath('suspended', true);

    $this->postJson('/api/v1/auth/login', [
        'email' => 'fixed.user@pr10.test',
        'password' => 'StrongPass123!',
    ])->assertForbidden();
});

test('super-admin can comp plan, apply overrides, restore deleted workspace, and inspect read-only', function (): void {
    $adminReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Super Admin',
        'email' => 'admin2@pr10.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'HQ',
    ])->assertCreated();
    User::query()->where('email', 'admin2@pr10.test')->update(['is_super_admin' => true]);
    $adminToken = (string) $adminReg->json('token');

    $tenantReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Tenant Owner',
        'email' => 'owner@tenant.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Gulf Logistics',
    ])->assertCreated();
    $orgId = (int) $tenantReg->json('organization.id');
    $tenantToken = (string) $tenantReg->json('token');

    // Comp plan to Pro + override monthly AI credits to 9999
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/organizations/{$orgId}/plan", [
            'plan_code' => 'pro',
            'period_days' => 90,
            'reason' => 'Pilot partner comp',
        ])
        ->assertOk();

    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/organizations/{$orgId}/overrides", [
            'feature_key' => 'monthly_ai_credits',
            'value' => 9999,
            'reason' => 'Enterprise onboarding boost',
        ])
        ->assertCreated();

    // Start read-only support impersonation
    $imp = $this->withToken($adminToken)
        ->postJson("/api/v1/admin/organizations/{$orgId}/impersonate", [
            'reason' => 'Troubleshooting aging report discrepancy',
        ])
        ->assertOk()
        ->assertJsonPath('read_only', true);

    $impToken = (string) $imp->json('token');
    $this->app['auth']->forgetGuards();

    // GET succeeds under read-only support token
    $this->withToken($impToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/billing/entitlements')
        ->assertOk()
        ->assertJsonPath('entitlements.monthly_ai_credits', 9999);

    // POST mutation is blocked with 403 during read-only inspection
    $this->withToken($impToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Blocked Write',
            'email' => 'blocked@test.com',
        ])
        ->assertForbidden();

    // Soft-delete workspace as owner, then restore as super-admin
    $this->app['auth']->forgetGuards();
    $this->withToken($tenantToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->deleteJson('/api/v1/settings/workspace', [
            'confirmation_name' => 'Gulf Logistics',
            'password' => 'StrongPass123!',
        ])
        ->assertUnprocessable(); // blocked because active Pro plan is not cancelled yet

    Organization::query()->findOrFail($orgId)->delete();
    expect(Organization::query()->find($orgId))->toBeNull();

    $this->app['auth']->forgetGuards();
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/organizations/{$orgId}/restore", [
            'reason' => 'Owner closed workspace by mistake',
        ])
        ->assertOk();

    expect(Organization::query()->find($orgId))->not->toBeNull();
});

test('support tickets work end-to-end with private internal notes hidden from customers', function (): void {
    $adminReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Support Lead',
        'email' => 'supportlead@pr10.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'HQ',
    ])->assertCreated();
    User::query()->where('email', 'supportlead@pr10.test')->update(['is_super_admin' => true]);
    $adminToken = (string) $adminReg->json('token');

    $userReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Billing Manager',
        'email' => 'bm@client.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Desert Trade',
    ])->assertCreated();
    $userToken = (string) $userReg->json('token');
    $orgId = (string) $userReg->json('organization.id');

    $created = $this->withToken($userToken)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/support/tickets', [
            'category' => 'billing',
            'priority' => 'high',
            'subject' => 'Need extra seats for auditors',
            'message' => 'Can we temporarily add 3 read-only seats for our year-end audit?',
            'page_url' => '/billing',
        ])
        ->assertCreated();

    $ticketId = (int) $created->json('ticket.id');

    $this->app['auth']->forgetGuards();

    // Admin adds a private internal note
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/tickets/{$ticketId}/replies", [
            'body' => 'Internal note: verify renewal history before granting seats.',
            'is_internal_note' => true,
        ])
        ->assertCreated();

    // Admin sends a public reply
    $this->withToken($adminToken)
        ->postJson("/api/v1/admin/tickets/{$ticketId}/replies", [
            'body' => 'Done — we added 3 temporary auditor seats to your workspace.',
            'is_internal_note' => false,
            'next_status' => 'resolved',
        ])
        ->assertCreated()
        ->assertJsonPath('status', 'resolved');

    // Customer sees only initial message + public reply (2 messages, never the internal note)
    $this->app['auth']->forgetGuards();
    $this->withToken($userToken)
        ->getJson("/api/v1/support/tickets/{$ticketId}")
        ->assertOk()
        ->assertJsonCount(2, 'messages');

    $this->withToken($userToken)
        ->postJson("/api/v1/support/tickets/{$ticketId}/close")
        ->assertOk()
        ->assertJsonPath('status', 'closed');

    $this->withToken($userToken)
        ->postJson("/api/v1/support/tickets/{$ticketId}/replies", [
            'body' => 'Trying to reply after close',
        ])
        ->assertUnprocessable();
});
