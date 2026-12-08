<?php

declare(strict_types=1);

use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\OrganizationRole;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
    Storage::fake('local');
});

test('csv upload strips UTF-8 BOM, validates preview, commits cleanly, and reverts atomically', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Ops Lead',
        'email' => 'ops@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Vector Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $csv = "\xEF\xBB\xBFInvoice #,Company,Billing Email,Issue Date,Due Date,Amount,Currency\n"
        ."CSV-1001,Acme Industrial,ap@acme.test,2026-11-01,2026-11-20,\"$1,500.50\",USD\n"
        ."CSV-1002,Beacon Labs,finance@beacon.test,2026-12-01,2026-12-30,2400.00,USD\n"
        ."CSV-1001,Acme Industrial,ap@acme.test,2026-11-01,2026-11-20,1500.50,USD\n"
        ."CSV-BAD,Broken Corp,not-an-email,2026-12-01,2026-12-15,500.00,USD\n";

    $file = UploadedFile::fake()->createWithContent('receivables.csv', $csv);

    $upload = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->post('/api/v1/imports/upload', ['file' => $file])
        ->assertCreated()
        ->assertJsonPath('suggested_mapping.invoice_number', 'Invoice #')
        ->assertJsonPath('suggested_mapping.customer_name', 'Company')
        ->assertJsonPath('suggested_mapping.total_amount', 'Amount');

    $batchId = $upload->json('batch.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/preview", [
            'column_mapping' => $upload->json('suggested_mapping'),
        ])
        ->assertOk()
        ->assertJsonPath('summary.total_rows', 4)
        ->assertJsonPath('summary.valid_rows', 2)
        ->assertJsonPath('summary.skipped_rows', 1)
        ->assertJsonPath('summary.failed_rows', 1);

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertOk()
        ->assertJsonPath('batch.status', 'completed')
        ->assertJsonPath('batch.imported_rows', 2);

    expect(Invoice::query()->where('organization_id', (int) $orgId)->count())->toBe(2)
        ->and(Customer::query()->where('organization_id', (int) $orgId)->count())->toBe(2);

    // Revert cleanly removes invoices and batch-created customers
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/revert")
        ->assertOk()
        ->assertJsonPath('batch.status', 'reverted');

    expect(Invoice::query()->where('organization_id', (int) $orgId)->count())->toBe(0)
        ->and(Customer::query()->where('organization_id', (int) $orgId)->count())->toBe(0);
});

test('reverting an import batch is blocked once a payment is recorded on an imported invoice', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Ledger Guard',
        'email' => 'guard@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Guard Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $csv = "invoice_number,customer,due_date,amount\nINV-PAY-1,Paid Client,2026-12-20,800.00\n";
    $file = UploadedFile::fake()->createWithContent('single.csv', $csv);

    $upload = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->post('/api/v1/imports/upload', ['file' => $file])
        ->assertCreated();

    $batchId = $upload->json('batch.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/preview", [
            'column_mapping' => $upload->json('suggested_mapping'),
        ])
        ->assertOk();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertOk();

    $invoice = Invoice::query()->where('organization_id', (int) $orgId)->firstOrFail();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoice->id}/payments", [
            'amount' => '200.00',
            'payment_date' => now()->toDateString(),
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/revert")
        ->assertUnprocessable();
});

test('csv import enforces active invoice quota, tenant isolation, and RBAC', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Quota Admin',
        'email' => 'qadmin@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Quota Agency',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (int) $reg->json('organization.id');
    $org = Organization::query()->findOrFail($orgId);

    app(EntitlementService::class)->setOverride($org, 'max_active_invoices', 1, 'Tight quota test');

    $csv = "invoice_number,customer,due_date,amount\nQ-1,Client 1,2026-12-20,100.00\nQ-2,Client 2,2026-12-25,200.00\n";
    $file = UploadedFile::fake()->createWithContent('quota.csv', $csv);

    $upload = $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->post('/api/v1/imports/upload', ['file' => $file])
        ->assertCreated();

    $batchId = $upload->json('batch.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/imports/{$batchId}/preview", [
            'column_mapping' => $upload->json('suggested_mapping'),
        ])
        ->assertOk()
        ->assertJsonPath('summary.exceeds_quota', true);

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertUnprocessable();

    // Cross-tenant isolation returns 404
    $regB = $this->postJson('/api/v1/auth/register', [
        'name' => 'Other Org',
        'email' => 'other@org.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Other Co',
    ])->assertCreated();

    $this->withToken($regB->json('token'))
        ->withHeader('X-Organization-Id', (string) $regB->json('organization.id'))
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertNotFound();

    // Read-Only cannot access imports
    $readOnly = User::factory()->create();
    $org->users()->attach($readOnly->id, ['role' => OrganizationRole::ReadOnly->value]);
    Sanctum::actingAs($readOnly);

    $this->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/imports')
        ->assertForbidden();
});

test('sample workspace seeds isolated data and clears it without touching real records', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Sandbox Founder',
        'email' => 'sandbox@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Sandbox Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    // Create 1 real customer & invoice first
    $realCustomer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', ['company_name' => 'Real Anchor Client'])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $realCustomer->json('customer.id'),
            'invoice_number' => 'REAL-001',
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(15)->toDateString(),
            'total_amount' => '1000.00',
        ])
        ->assertCreated();

    // Seed sample workspace (6 clients + 12 invoices)
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/onboarding/sample-data')
        ->assertCreated()
        ->assertJsonPath('seeded.customers_created', 6)
        ->assertJsonPath('seeded.invoices_created', 12);

    // Prevent double-seeding
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/onboarding/sample-data')
        ->assertUnprocessable();

    // Dashboard now reflects live aging across buckets
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/dashboard/summary')
        ->assertOk()
        ->assertJsonPath('kpis.active_customer_count', 7);

    // Clearing sample data removes sample records only and preserves REAL-001
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->deleteJson('/api/v1/onboarding/sample-data')
        ->assertOk()
        ->assertJsonPath('removed.customers_removed', 6)
        ->assertJsonPath('removed.invoices_removed', 12);

    expect(Invoice::query()->where('organization_id', (int) $orgId)->pluck('invoice_number')->all())
        ->toBe(['REAL-001'])
        ->and(Customer::query()->where('organization_id', (int) $orgId)->count())->toBe(1);
});
