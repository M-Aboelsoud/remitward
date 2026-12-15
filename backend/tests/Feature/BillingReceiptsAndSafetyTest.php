<?php

declare(strict_types=1);

use App\Domains\Organizations\Models\Organization;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
    Storage::fake('local');
});

test('owner can upgrade plan, cancel at period end, and verified Lemon Squeezy webhook updates subscription', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Billing Owner',
        'email' => 'billing@pr9.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Billing Co',
    ])->assertCreated();

    $token = (string) $reg->json('token');
    $orgId = (int) $reg->json('organization.id');

    // Manual driver upgrades instantly to Growth
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/billing/checkout', ['plan_code' => 'growth'])
        ->assertOk()
        ->assertJsonPath('mode', 'instant');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/billing/entitlements')
        ->assertOk()
        ->assertJsonPath('subscription.plan_code', 'growth')
        ->assertJsonPath('usage.max_active_invoices', 200);

    // Owner schedules cancellation at period end
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/billing/cancel')
        ->assertOk()
        ->assertJsonPath('cancel_at_period_end', true);

    // Signed Lemon Squeezy webhook switches plan to Pro
    config()->set('remitward.billing.lemonsqueezy.webhook_secret', 'test_ls_secret');
    $payload = json_encode([
        'meta' => [
            'event_name' => 'subscription_created',
            'custom_data' => [
                'organization_id' => (string) $orgId,
                'plan_code' => 'pro',
            ],
        ],
        'data' => [
            'id' => 'sub_ls_999',
            'attributes' => [
                'status' => 'active',
                'customer_id' => 'cust_ls_111',
                'renews_at' => now()->addMonth()->toIso8601String(),
            ],
        ],
    ], JSON_THROW_ON_ERROR);

    $signature = hash_hmac('sha256', $payload, 'test_ls_secret');

    $this->call(
        'POST',
        '/api/v1/webhooks/billing/lemonsqueezy',
        [],
        [],
        [],
        ['HTTP_X_SIGNATURE' => $signature, 'CONTENT_TYPE' => 'application/json'],
        $payload,
    )->assertOk();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/billing/entitlements')
        ->assertOk()
        ->assertJsonPath('subscription.plan_code', 'pro');
});

test('payment receipt attachment stores on private disk and enforces tenant isolation on download', function (): void {
    $orgA = $this->postJson('/api/v1/auth/register', [
        'name' => 'Owner A',
        'email' => 'orga@pr9.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Tenant Alpha',
    ])->assertCreated();

    $orgB = $this->postJson('/api/v1/auth/register', [
        'name' => 'Owner B',
        'email' => 'orgb@pr9.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Tenant Beta',
    ])->assertCreated();

    $tokenA = (string) $orgA->json('token');
    $orgAId = (string) $orgA->json('organization.id');

    $customer = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/customers', ['company_name' => 'Client A', 'email' => 'ap@clienta.test'])
        ->assertCreated();

    $invoice = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-RCPT-01',
            'issue_date' => now()->subDays(5)->toDateString(),
            'due_date' => now()->addDays(10)->toDateString(),
            'total_amount' => '1000.00',
        ])
        ->assertCreated();

    $invoiceId = (int) $invoice->json('invoice.id');
    $receiptPdf = UploadedFile::fake()->create('wire-slip.pdf', 120, 'application/pdf');

    $pmt = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->post("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '500.00',
            'payment_date' => now()->toDateString(),
            'reference' => 'WIRE-8841',
            'receipt' => $receiptPdf,
        ])
        ->assertCreated()
        ->assertJsonPath('payment.has_receipt', true)
        ->assertJsonPath('payment.receipt_name', 'wire-slip.pdf');

    $paymentId = (int) $pmt->json('payment.id');

    // Tenant A downloads receipt cleanly
    $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->get("/api/v1/payments/{$paymentId}/receipt")
        ->assertOk();

    // Tenant B is blocked with 404
    $this->withToken((string) $orgB->json('token'))
        ->withHeader('X-Organization-Id', (string) $orgB->json('organization.id'))
        ->get("/api/v1/payments/{$paymentId}/receipt")
        ->assertNotFound();
});

test('invite cooldown blocks rapid spam and owner can soft-delete workspace on free plan', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Safety Owner',
        'email' => 'safety@pr9.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Closable Corp',
    ])->assertCreated();

    $token = (string) $reg->json('token');
    $orgId = (int) $reg->json('organization.id');

    // First invite succeeds
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'target@pr9.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    // Immediate resend hits 5-minute cooldown (429)
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'target@pr9.test',
            'role' => 'finance',
        ])
        ->assertStatus(429);

    // Owner soft-deletes workspace with exact name & password
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->deleteJson('/api/v1/settings/workspace', [
            'confirmation_name' => 'Closable Corp',
            'password' => 'StrongPass123!',
        ])
        ->assertOk();

    expect(Organization::query()->find($orgId))->toBeNull()
        ->and(Organization::withTrashed()->find($orgId))->not->toBeNull();
});

test('non-admin members can leave a workspace while sole owner is blocked', function (): void {
    $ownerReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Sole Owner',
        'email' => 'soleowner@pr9.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Leave Test Co',
    ])->assertCreated();

    $ownerToken = (string) $ownerReg->json('token');
    $orgId = (int) $ownerReg->json('organization.id');

    // Sole owner cannot leave
    $this->withToken($ownerToken)
        ->postJson("/api/v1/organizations/{$orgId}/leave")
        ->assertUnprocessable();

    // Invite a Finance user and accept
    $invite = $this->withToken($ownerToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'finance.leaver@pr9.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    $join = $this->postJson('/api/v1/invitations/accept-new', [
        'token' => (string) $invite->json('invitation.invite_token'),
        'name' => 'Finance Staff',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
    ])->assertCreated();

    $this->app['auth']->forgetGuards();

    // Finance user can leave cleanly without team.manage permission
    $this->withToken((string) $join->json('token'))
        ->postJson("/api/v1/organizations/{$orgId}/leave")
        ->assertOk();
});
