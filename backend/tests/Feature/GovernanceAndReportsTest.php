<?php

declare(strict_types=1);

use App\Domains\Collections\Models\CollectionTask;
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
    Storage::fake('public');
});

test('workspace settings update logo and payment instructions which flow into AI drafts and quickstart', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Settings Owner',
        'email' => 'settings@gov.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Gulf Advisory WLL',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/settings/workspace', [
            'tax_id' => 'CR-994120',
            'description' => 'B2B financial and technical consultancy.',
            'payment_instructions' => 'QNB IBAN QA00QNBA000000000000123456',
            'payment_link' => 'https://pay.gulfadvisory.example/settle',
        ])
        ->assertOk()
        ->assertJsonPath('workspace.tax_id', 'CR-994120')
        ->assertJsonPath('workspace.payment_instructions', 'QNB IBAN QA00QNBA000000000000123456');

    // Upload a tiny valid 1x1 PNG logo without requiring the GD extension
    $tinyPng = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', true);
    $logoFile = UploadedFile::fake()->createWithContent('logo.png', (string) $tinyPng);

    $logoUpload = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->post('/api/v1/settings/workspace/logo', ['logo' => $logoFile])
        ->assertOk();

    expect($logoUpload->json('workspace.logo_url'))->not->toBeNull();

    // Quickstart telemetry now reflects configured payment instructions
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/dashboard/summary')
        ->assertOk()
        ->assertJsonPath('quickstart.has_payment_instructions', true);

    // AI draft automatically includes the workspace's bank IBAN
    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Doha Logistics',
            'email' => 'ap@dohalogistics.test',
        ])
        ->assertCreated();

    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-PAY-INST',
            'issue_date' => now()->subDays(35)->toDateString(),
            'due_date' => now()->subDays(5)->toDateString(),
            'total_amount' => '3200.00',
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk();

    $task = CollectionTask::query()->where('invoice_id', $invoice->json('invoice.id'))->firstOrFail();

    $draft = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/collections/tasks/{$task->id}/draft")
        ->assertOk();

    expect((string) $draft->json('task.draft_body'))->toContain('QNB IBAN QA00QNBA000000000000123456');

    // Read-Only user cannot mutate workspace settings
    $readOnly = User::factory()->create();
    Organization::query()->findOrFail((int) $orgId)
        ->users()
        ->attach($readOnly->id, ['role' => OrganizationRole::ReadOnly->value]);

    Sanctum::actingAs($readOnly);

    $this->withHeader('X-Organization-Id', $orgId)
        ->patchJson('/api/v1/settings/workspace', ['tax_id' => 'HACK'])
        ->assertForbidden();
});

test('monthly summary, customer statement running balance, csv aging export, and audit log filtering work accurately', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Controller Lead',
        'email' => 'controller@reports.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'LedgerWorks',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => '=ExcelInject Co',
            'email' => 'ap@excel.test',
        ])
        ->assertCreated();

    $customerId = $customer->json('customer.id');

    $inv = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customerId,
            'invoice_number' => 'INV-RPT-1',
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(15)->toDateString(),
            'total_amount' => '1000.00',
        ])
        ->assertCreated();

    $invoiceId = $inv->json('invoice.id');

    // Partial payment + reversal verify statement running balance accuracy
    $pay = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '400.00',
            'payment_date' => now()->toDateString(),
            'reference' => 'WIRE-400',
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/payments/'.$pay->json('payment.id').'/reverse', [
            'reason' => 'Returned wire',
        ])
        ->assertCreated();

    // Monthly report reflects net 0.00 collected after reversal and 1000.00 invoiced
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/reports/monthly-summary?months=6')
        ->assertOk()
        ->assertJsonPath('totals.invoiced_amount', '1000.00')
        ->assertJsonPath('totals.collected_amount', '0.00')
        ->assertJsonPath('totals.current_outstanding', '1000.00');

    // Customer statement has 3 entries (invoice, payment, reversal) and closes at exact 1000.00
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson("/api/v1/reports/customers/{$customerId}/statement")
        ->assertOk()
        ->assertJsonCount(3, 'entries')
        ->assertJsonPath('summary.closing_balance', '1000.00');

    // Aging CSV export neutralizes leading '=' formula injection
    $csvResponse = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->get('/api/v1/reports/export/aging-csv')
        ->assertOk();

    $csvContent = $csvResponse->streamedContent();
    expect($csvContent)->toContain("'=ExcelInject Co")
        ->and($csvContent)->toContain('INV-RPT-1');

    // Full Audit Log returns filterable entries with before/after metadata
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/audit-logs?entity_type=invoice')
        ->assertOk()
        ->assertJsonStructure([
            'data' => [['id', 'action', 'actor_type', 'actor_name', 'entity_type', 'created_at']],
            'filters' => ['entity_types'],
            'meta' => ['total'],
        ]);
});
