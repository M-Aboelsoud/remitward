<?php

declare(strict_types=1);

use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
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

test('xlsx upload parses native excel workbook with shared strings, sparse columns, and serial dates, commits, and reverts', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Excel Ops',
        'email' => 'excel@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Excel Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $tmpFile = tempnam(sys_get_temp_dir(), 'rw_test_xlsx_');
    expect($tmpFile)->not->toBeFalse();

    $zip = new ZipArchive;
    expect($zip->open((string) $tmpFile, ZipArchive::CREATE | ZipArchive::OVERWRITE))->toBeTrue();

    $zip->addFromString(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            .'<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
            .'</Types>'
    );

    $zip->addFromString(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            .'</Relationships>'
    );

    $zip->addFromString(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            .'<sheets><sheet name="Invoices" sheetId="1" r:id="rId1"/></sheets>'
            .'</workbook>'
    );

    $zip->addFromString(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            .'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
            .'</Relationships>'
    );

    // Shared strings: 0..5 headers, 6..10 row values
    $zip->addFromString(
        'xl/sharedStrings.xml',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="11" uniqueCount="11">'
            .'<si><t>Inv #</t></si>'
            .'<si><t>Client Name</t></si>'
            .'<si><t>Billing Email</t></si>'
            .'<si><t>Notes</t></si>'
            .'<si><t>Due Date</t></si>'
            .'<si><t>Balance Due</t></si>'
            .'<si><t>XLSX-101</t></si>'
            .'<si><t>Aurora Supply</t></si>'
            .'<si><t>ap@aurora.test</t></si>'
            .'<si><t>XLSX-102</t></si>'
            .'<si><t>Nordic Freight</t></si>'
            .'</sst>'
    );

    // Row 2 omits D2 (sparse empty Notes column) and uses Excel serial 46376 (2026-12-20)
    // Row 3 uses inlineStr for Notes and ISO date string
    $zip->addFromString(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<sheetData>'
            .'<row r="1">'
            .'<c r="A1" t="s"><v>0</v></c>'
            .'<c r="B1" t="s"><v>1</v></c>'
            .'<c r="C1" t="s"><v>2</v></c>'
            .'<c r="D1" t="s"><v>3</v></c>'
            .'<c r="E1" t="s"><v>4</v></c>'
            .'<c r="F1" t="s"><v>5</v></c>'
            .'</row>'
            .'<row r="2">'
            .'<c r="A2" t="s"><v>6</v></c>'
            .'<c r="B2" t="s"><v>7</v></c>'
            .'<c r="C2" t="s"><v>8</v></c>'
            .'<c r="E2"><v>46376</v></c>'
            .'<c r="F2"><v>4250.75</v></c>'
            .'</row>'
            .'<row r="3">'
            .'<c r="A3" t="s"><v>9</v></c>'
            .'<c r="B3" t="s"><v>10</v></c>'
            .'<c r="D3" t="inlineStr"><is><t>Q4 Freight</t></is></c>'
            .'<c r="E3" t="inlineStr"><is><t>2026-12-28</t></is></c>'
            .'<c r="F3"><v>1900</v></c>'
            .'</row>'
            .'</sheetData>'
            .'</worksheet>'
    );

    $zip->close();

    $binary = file_get_contents((string) $tmpFile);
    @unlink((string) $tmpFile);

    expect($binary)->toBeString();

    $file = UploadedFile::fake()->createWithContent('aging-report.xlsx', (string) $binary);

    $upload = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->post('/api/v1/imports/upload', ['file' => $file])
        ->assertCreated()
        ->assertJsonPath('suggested_mapping.invoice_number', 'Inv #')
        ->assertJsonPath('suggested_mapping.customer_name', 'Client Name')
        ->assertJsonPath('suggested_mapping.due_date', 'Due Date')
        ->assertJsonPath('suggested_mapping.total_amount', 'Balance Due');

    $batchId = $upload->json('batch.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/preview", [
            'column_mapping' => $upload->json('suggested_mapping'),
        ])
        ->assertOk()
        ->assertJsonPath('summary.total_rows', 2)
        ->assertJsonPath('summary.valid_rows', 2)
        ->assertJsonPath('summary.failed_rows', 0);

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertOk()
        ->assertJsonPath('batch.status', 'completed')
        ->assertJsonPath('batch.imported_rows', 2);

    $inv1 = Invoice::query()
        ->where('organization_id', (int) $orgId)
        ->where('invoice_number', 'XLSX-101')
        ->firstOrFail();

    $inv2 = Invoice::query()
        ->where('organization_id', (int) $orgId)
        ->where('invoice_number', 'XLSX-102')
        ->firstOrFail();

    expect($inv1->due_date->toDateString())->toBe('2026-12-20')
        ->and($inv1->total_amount)->toBe('4250.7500')
        ->and($inv1->description)->toBeNull()
        ->and($inv2->due_date->toDateString())->toBe('2026-12-28')
        ->and($inv2->total_amount)->toBe('1900.0000')
        ->and($inv2->description)->toBe('Q4 Freight');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/revert")
        ->assertOk()
        ->assertJsonPath('batch.status', 'reverted');

    expect(Invoice::query()->where('organization_id', (int) $orgId)->count())->toBe(0)
        ->and(Customer::query()->where('organization_id', (int) $orgId)->count())->toBe(0);
});

test('csv upload auto-detects semicolon delimiter and parses european decimal amounts', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'EU Finance',
        'email' => 'eu@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Euro Desk',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $csv = "Invoice #;Company;Billing Email;Due Date;Amount;Currency\n"
        ."EU-2001;Rhein GmbH;ap@rhein.test;2026-12-25;€3.450,00;EUR\n"
        ."EU-2002;Alpen AG;finance@alpen.test;2026-12-28;1250,50;EUR\n";

    $file = UploadedFile::fake()->createWithContent('eu-receivables.csv', $csv);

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
        ->assertOk()
        ->assertJsonPath('summary.valid_rows', 2);

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertOk();

    $inv1 = Invoice::query()
        ->where('organization_id', (int) $orgId)
        ->where('invoice_number', 'EU-2001')
        ->firstOrFail();

    $inv2 = Invoice::query()
        ->where('organization_id', (int) $orgId)
        ->where('invoice_number', 'EU-2002')
        ->firstOrFail();

    expect($inv1->total_amount)->toBe('3450.0000')
        ->and($inv1->currency)->toBe('EUR')
        ->and($inv2->total_amount)->toBe('1250.5000')
        ->and($inv2->currency)->toBe('EUR');
});

test('bulk commit chunks more than 250 invoices cleanly in a single transaction', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Bulk Importer',
        'email' => 'bulk@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Scale Corp',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (int) $reg->json('organization.id');
    $org = Organization::query()->findOrFail($orgId);

    app(EntitlementService::class)->setOverride($org, 'max_active_invoices', 500, 'Bulk chunk commit test');

    $pastDue = now()->subDays(10)->toDateString();
    $futureDue = now()->addDays(15)->toDateString();

    $lines = ['invoice_number,customer,due_date,amount'];

    for ($i = 1; $i <= 300; $i++) {
        $due = $i <= 100 ? $pastDue : $futureDue;
        $lines[] = sprintf('BULK-%04d,Bulk Client %d,%s,%d.00', $i, ($i % 10) + 1, $due, 100 + $i);
    }

    $file = UploadedFile::fake()->createWithContent('bulk-300.csv', implode("\n", $lines)."\n");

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
        ->assertJsonPath('summary.valid_rows', 300);

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/imports/{$batchId}/commit")
        ->assertOk()
        ->assertJsonPath('batch.status', 'completed')
        ->assertJsonPath('batch.imported_rows', 300);

    $overdueCount = Invoice::query()
        ->where('organization_id', $orgId)
        ->where('status', InvoiceStatus::Overdue->value)
        ->count();

    $openCount = Invoice::query()
        ->where('organization_id', $orgId)
        ->where('status', InvoiceStatus::Open->value)
        ->count();

    $sampleInvoice = Invoice::query()
        ->where('organization_id', $orgId)
        ->where('invoice_number', 'BULK-0001')
        ->firstOrFail();

    expect($overdueCount)->toBe(100)
        ->and($openCount)->toBe(200)
        ->and($sampleInvoice->source)->toBe(InvoiceSource::Csv)
        ->and($sampleInvoice->created_at)->not->toBeNull()
        ->and($sampleInvoice->updated_at)->not->toBeNull();
});

test('upload rejects unsupported file types with 422', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Mime Guard',
        'email' => 'mime@agency.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Mime Studio',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $pdf = UploadedFile::fake()->create('invoices.pdf', 50, 'application/pdf');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->withHeader('Accept', 'application/json')
        ->post('/api/v1/imports/upload', ['file' => $pdf])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['file']);
});
