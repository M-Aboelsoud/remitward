<?php

declare(strict_types=1);

use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\OrganizationRole;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('partial payments, full settlement, and immutable reversals maintain exact decimal math', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Finance Lead',
        'email' => 'lead@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Atlas Digital',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Meridian Corp',
            'contact_name' => 'Tariq AP',
            'email' => 'ap@meridian.test',
            'currency' => 'USD',
        ])
        ->assertCreated();

    $customerId = $customer->json('customer.id');

    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customerId,
            'invoice_number' => 'INV-2026-1001',
            'issue_date' => now()->subDays(20)->toDateString(),
            'due_date' => now()->addDays(10)->toDateString(),
            'total_amount' => '1250.55',
        ])
        ->assertCreated()
        ->assertJsonPath('invoice.status', 'open')
        ->assertJsonPath('invoice.outstanding_amount', '1250.55');

    $invoiceId = $invoice->json('invoice.id');

    // Partial payment
    $payment1 = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '500.25',
            'payment_date' => now()->toDateString(),
            'reference' => 'WIRE-001',
        ])
        ->assertCreated()
        ->assertJsonPath('invoice.paid_amount', '500.25')
        ->assertJsonPath('invoice.outstanding_amount', '750.30')
        ->assertJsonPath('invoice.status', 'partially_paid');

    // Overpayment rejected
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '750.31',
            'payment_date' => now()->toDateString(),
        ])
        ->assertUnprocessable();

    // Settling payment marks invoice paid
    $payment2 = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '750.30',
            'payment_date' => now()->toDateString(),
            'reference' => 'WIRE-002',
        ])
        ->assertCreated()
        ->assertJsonPath('invoice.paid_amount', '1250.55')
        ->assertJsonPath('invoice.outstanding_amount', '0.00')
        ->assertJsonPath('invoice.status', 'paid');

    // Direct mutation of payment ledger row is hard-blocked
    $ledgerRow = Payment::query()->findOrFail($payment2->json('payment.id'));
    expect(fn () => $ledgerRow->update(['amount' => '1.0000']))->toThrow(LogicException::class)
        ->and(fn () => $ledgerRow->delete())->toThrow(LogicException::class);

    // Reversing payment 2 restores balance and status deterministically
    $payment2Id = $payment2->json('payment.id');
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/payments/{$payment2Id}/reverse", [
            'reason' => 'Bank wire bounced back',
        ])
        ->assertCreated()
        ->assertJsonPath('reversal.amount', '-750.30')
        ->assertJsonPath('invoice.paid_amount', '500.25')
        ->assertJsonPath('invoice.outstanding_amount', '750.30')
        ->assertJsonPath('invoice.status', 'partially_paid');

    // Double reversal is blocked
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/payments/{$payment2Id}/reverse", [
            'reason' => 'Duplicate attempt',
        ])
        ->assertUnprocessable();

    // Original payment 1 still intact
    expect($payment1->json('payment.id'))->toBeInt();
});

test('dashboard summary computes aging buckets and enforces tenant isolation and RBAC', function (): void {
    $regA = $this->postJson('/api/v1/auth/register', [
        'name' => 'Owner A',
        'email' => 'a@org-a.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Org A',
    ])->assertCreated();

    $tokenA = $regA->json('token');
    $orgAId = (string) $regA->json('organization.id');

    $customerA = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/customers', ['company_name' => 'Client A'])
        ->assertCreated();

    $customerAId = $customerA->json('customer.id');

    // Current invoice ($1000)
    $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customerAId,
            'invoice_number' => 'INV-CUR',
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(15)->toDateString(),
            'total_amount' => '1000.00',
        ])
        ->assertCreated();

    // 45 days overdue invoice ($2500)
    $overdueInv = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customerAId,
            'invoice_number' => 'INV-OVD',
            'issue_date' => now()->subDays(60)->toDateString(),
            'due_date' => now()->subDays(45)->toDateString(),
            'total_amount' => '2500.00',
        ])
        ->assertCreated()
        ->assertJsonPath('invoice.status', 'overdue');

    $summary = $this->withToken($tokenA)
        ->withHeader('X-Organization-Id', $orgAId)
        ->getJson('/api/v1/dashboard/summary')
        ->assertOk()
        ->assertJsonPath('kpis.total_outstanding', '3500.00')
        ->assertJsonPath('kpis.total_overdue', '2500.00')
        ->assertJsonPath('kpis.open_invoice_count', 2)
        ->assertJsonPath('kpis.overdue_invoice_count', 1);

    $buckets = collect($summary->json('aging_buckets'))->keyBy('key');
    expect($buckets['current']['amount'])->toBe('1000.00')
        ->and($buckets['days_31_60']['amount'])->toBe('2500.00');

    // Cross-tenant isolation: Org B gets 404 for Org A's invoice
    $regB = $this->postJson('/api/v1/auth/register', [
        'name' => 'Owner B',
        'email' => 'b@org-b.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Org B',
    ])->assertCreated();

    $this->withToken($regB->json('token'))
        ->withHeader('X-Organization-Id', (string) $regB->json('organization.id'))
        ->getJson('/api/v1/invoices/'.$overdueInv->json('invoice.id'))
        ->assertNotFound();

    // Read-Only member can view dashboard and invoices, but cannot create invoices or record payments
    $readOnly = User::factory()->create();
    Organization::query()->findOrFail((int) $orgAId)
        ->users()
        ->attach($readOnly->id, ['role' => OrganizationRole::ReadOnly->value]);

    Sanctum::actingAs($readOnly);

    $this->withHeader('X-Organization-Id', $orgAId)
        ->getJson('/api/v1/invoices')
        ->assertOk();

    $this->withHeader('X-Organization-Id', $orgAId)
        ->postJson('/api/v1/invoices/'.$overdueInv->json('invoice.id').'/payments', [
            'amount' => '100.00',
            'payment_date' => now()->toDateString(),
        ])
        ->assertForbidden();
});

test('active invoice quota enforces plan entitlement and custom overrides', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Quota Tester',
        'email' => 'quota@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Quota Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (int) $reg->json('organization.id');
    $org = Organization::query()->findOrFail($orgId);

    app(EntitlementService::class)->setOverride($org, 'max_active_invoices', 1, 'Test quota cap');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/customers', ['company_name' => 'Cap Client'])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-1',
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(14)->toDateString(),
            'total_amount' => '500.00',
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-2',
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(14)->toDateString(),
            'total_amount' => '500.00',
        ])
        ->assertUnprocessable();
});
