<?php

declare(strict_types=1);

use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Collections\Services\SuppressionGuard;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\OrganizationRole;
use App\Support\Enums\PaymentPromiseStatus;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('scheduler seeds default cadence, queues highest matching stage idempotently, and auto-suppresses on payment', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Collections Owner',
        'email' => 'owner@collect.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'CollectOps LLC',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Late Payer Co',
            'email' => 'ap@latepayer.test',
        ])
        ->assertCreated();

    // 20 days overdue -> highest matching default rule is +14 days (escalation), NOT 5 duplicate tasks
    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-COL-1',
            'issue_date' => now()->subDays(50)->toDateString(),
            'due_date' => now()->subDays(20)->toDateString(),
            'total_amount' => '1500.00',
        ])
        ->assertCreated();

    $invoiceId = $invoice->json('invoice.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.tasks_created', 1);

    // Second run is strictly idempotent
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.tasks_created', 0);

    $task = CollectionTask::query()->where('invoice_id', $invoiceId)->firstOrFail();
    expect($task->trigger_days_offset)->toBe(14)
        ->and($task->status)->toBe(CollectionTaskStatus::PendingDraft);

    // Paying the invoice in full immediately suppresses the open collection task
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/payments", [
            'amount' => '1500.00',
            'payment_date' => now()->toDateString(),
        ])
        ->assertCreated();

    $task->refresh();
    expect($task->status)->toBe(CollectionTaskStatus::Suppressed)
        ->and($task->suppression_reason)->toBe('invoice_paid');
});

test('suppression guard blocks paused customers, disputes, active promises, and resumes on broken promises', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Guard Owner',
        'email' => 'guard@collect.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'GuardOps LLC',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Promiser Corp',
            'email' => 'billing@promiser.test',
        ])
        ->assertCreated();

    $customerId = $customer->json('customer.id');

    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customerId,
            'invoice_number' => 'INV-SUP-1',
            'issue_date' => now()->subDays(40)->toDateString(),
            'due_date' => now()->subDays(10)->toDateString(),
            'total_amount' => '2000.00',
        ])
        ->assertCreated();

    $invoiceId = $invoice->json('invoice.id');

    // Open a dispute -> transitions invoice to disputed & blocks scheduler
    $dispute = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/disputes", [
            'reason_code' => 'missing_po',
            'summary' => 'Client AP requires updated PO reference on header.',
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.tasks_created', 0);

    // Resolve dispute -> invoice returns to overdue
    $disputeId = $dispute->json('dispute.id');
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/disputes/{$disputeId}/resolve", [
            'status' => 'resolved',
            'resolution_notes' => 'Re-issued PDF with PO #4421.',
        ])
        ->assertOk();

    expect(Invoice::query()->findOrFail($invoiceId)->status->value)->toBe('overdue');

    // Add an active payment promise in the future -> blocks scheduler
    $promise = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/promises", [
            'promised_amount' => '2000.00',
            'promised_date' => now()->addDays(5)->toDateString(),
            'notes' => 'Confirmed for Thursday wire run.',
        ])
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.tasks_created', 0)
        ->assertJsonPath('summary.invoices_blocked', 1);

    // Simulate promise date passing without payment -> scheduler marks it broken and queues task
    $promiseModel = PaymentPromise::query()->findOrFail($promise->json('promise.id'));
    $promiseModel->promised_date = now()->subDay();
    $promiseModel->save();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.broken_promises', 1)
        ->assertJsonPath('summary.tasks_created', 1);

    expect($promiseModel->refresh()->status)->toBe(PaymentPromiseStatus::Broken);

    // Pausing customer immediately suppresses the queued task
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/customers/{$customerId}/toggle-pause", [
            'paused' => true,
            'reason' => 'Founder speaking directly with CFO',
        ])
        ->assertOk();

    $queuedTask = CollectionTask::query()->where('invoice_id', $invoiceId)->firstOrFail();
    expect($queuedTask->status)->toBe(CollectionTaskStatus::Suppressed)
        ->and($queuedTask->suppression_reason)->toBe('customer_paused');
});

test('sample invoices are allowed in queue previews but hard-blocked for live dispatch, and RBAC protects rules', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Sandbox Owner',
        'email' => 'sbx@collect.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Sandbox Ops',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (int) $reg->json('organization.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/onboarding/sample-data')
        ->assertCreated();

    // Sample overdue invoices generate tasks for safe Approval Queue walkthrough
    $run = $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk();

    expect($run->json('summary.tasks_created'))->toBeGreaterThan(0);

    // Live dispatch check hard-blocks sample records
    $sampleInvoice = Invoice::query()->where('organization_id', $orgId)->where('is_sample', true)->where('status', 'overdue')->firstOrFail();
    $liveDecision = app(SuppressionGuard::class)->evaluate($sampleInvoice, now()->startOfDay(), forLiveDispatch: true);
    expect($liveDecision->allowed)->toBeFalse()
        ->and($liveDecision->reasonCode)->toBe('sample_data_blocked');

    // Clearing sample data succeeds cleanly even after collection tasks exist
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->deleteJson('/api/v1/onboarding/sample-data')
        ->assertOk();

    // Finance user can view rules and run scheduler, but cannot mutate cadence rules (403)
    $org = Organization::query()->findOrFail($orgId);
    $finance = User::factory()->create();
    $org->users()->attach($finance->id, ['role' => OrganizationRole::Finance->value]);
    Sanctum::actingAs($finance);

    $this->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/collections/rules')
        ->assertOk();

    $this->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/collections/rules', [
            'name' => 'Unauthorized Rule',
            'trigger_days_offset' => 30,
            'tone' => 'firm',
        ])
        ->assertForbidden();
});
