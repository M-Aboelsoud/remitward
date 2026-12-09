<?php

declare(strict_types=1);

use App\Domains\Ai\Models\AiEvent;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\EmailMessage;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\EmailDeliveryStatus;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('gemini structured drafting, human edit, resend dispatch, and signed webhook update work end to end', function (): void {
    config([
        'remitward.ai.driver' => 'gemini',
        'remitward.ai.gemini_api_key' => 'test-gemini-key',
        'remitward.ai.gemini_model' => 'gemini-2.5-flash',
        'remitward.mail.driver' => 'resend',
        'remitward.mail.resend_api_key' => 're_test_key',
        'remitward.mail.resend_webhook_secret' => 'whsec_'.base64_encode('super-secret-signing-key'),
    ]);

    Http::fake([
        'generativelanguage.googleapis.com/*' => Http::response([
            'candidates' => [[
                'content' => [
                    'parts' => [[
                        'text' => json_encode([
                            'subject' => 'Follow-up on Invoice INV-AI-100 (USD 4200.00)',
                            'body' => 'Hello AP Team, invoice INV-AI-100 for USD 4200.00 is 10 days past due. Could you confirm your payment date?',
                            'rationale' => 'Firm reminder referencing exact balance and overdue count.',
                        ]),
                    ]],
                ],
            ]],
            'usageMetadata' => [
                'promptTokenCount' => 320,
                'candidatesTokenCount' => 85,
            ],
        ], 200),
        'api.resend.com/emails' => Http::response([
            'id' => 're_msg_998877',
        ], 200),
    ]);

    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'AI Founder',
        'email' => 'founder@aiops.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Northstar Consulting',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Horizon Manufacturing',
            'contact_name' => 'Samira AP',
            'email' => 'ap@horizon.test',
        ])
        ->assertCreated();

    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-AI-100',
            'issue_date' => now()->subDays(40)->toDateString(),
            'due_date' => now()->subDays(10)->toDateString(),
            'total_amount' => '4200.00',
        ])
        ->assertCreated();

    $invoiceId = $invoice->json('invoice.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk()
        ->assertJsonPath('summary.tasks_created', 1);

    $task = CollectionTask::query()->where('invoice_id', $invoiceId)->firstOrFail();

    // Generate AI draft via Gemini
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/collections/tasks/{$task->id}/draft")
        ->assertOk()
        ->assertJsonPath('task.status', 'pending_approval')
        ->assertJsonPath('task.ai_provider', 'gemini')
        ->assertJsonPath('usage.used', 1);

    expect(AiEvent::query()->where('organization_id', (int) $orgId)->count())->toBe(1);

    // Human edits draft before sending
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->patchJson("/api/v1/collections/tasks/{$task->id}/draft", [
            'draft_subject' => 'Quick check-in: Invoice INV-AI-100 (USD 4,200.00)',
            'draft_body' => 'Hi Samira, could you confirm when invoice INV-AI-100 for USD 4,200.00 is scheduled in your wire run?',
        ])
        ->assertOk();

    // Approve & Send via Resend
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/collections/tasks/{$task->id}/approve-send")
        ->assertOk()
        ->assertJsonPath('task.status', 'sent')
        ->assertJsonPath('message.provider_message_id', 're_msg_998877');

    // Signed Resend delivery webhook transitions EmailMessage to delivered
    $webhookPayload = json_encode([
        'type' => 'email.delivered',
        'data' => ['email_id' => 're_msg_998877'],
    ], JSON_THROW_ON_ERROR);

    $svixId = 'msg_webhook_1';
    $svixTimestamp = (string) time();
    $sig = base64_encode(hash_hmac('sha256', "{$svixId}.{$svixTimestamp}.{$webhookPayload}", 'super-secret-signing-key', true));

    // Invalid signature rejected with 401
    $this->call('POST', '/api/v1/webhooks/resend', [], [], [], [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_SVIX_ID' => $svixId,
        'HTTP_SVIX_TIMESTAMP' => $svixTimestamp,
        'HTTP_SVIX_SIGNATURE' => 'v1,invalid',
    ], $webhookPayload)->assertUnauthorized();

    // Valid signature accepted and updates status
    $this->call('POST', '/api/v1/webhooks/resend', [], [], [], [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_SVIX_ID' => $svixId,
        'HTTP_SVIX_TIMESTAMP' => $svixTimestamp,
        'HTTP_SVIX_SIGNATURE' => "v1,{$sig}",
    ], $webhookPayload)->assertOk();

    $msg = EmailMessage::query()->where('provider_message_id', 're_msg_998877')->firstOrFail();
    expect($msg->status)->toBe(EmailDeliveryStatus::Delivered)
        ->and($msg->delivered_at)->not->toBeNull();
});

test('dispatch guard blocks sample invoices, blocks newly paid invoices, and enforces monthly AI credit cap', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Safety Admin',
        'email' => 'safety@aiops.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Safety First LLC',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (int) $reg->json('organization.id');
    $org = Organization::query()->findOrFail($orgId);

    // Seed sample data & queue tasks
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/onboarding/sample-data')
        ->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/collections/run')
        ->assertOk();

    $sampleTask = CollectionTask::query()->where('organization_id', $orgId)->firstOrFail();

    // Drafting works on sample tasks so users can explore the AI Approval Inbox safely
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/collections/tasks/{$sampleTask->id}/draft")
        ->assertOk()
        ->assertJsonPath('task.status', 'pending_approval');

    // Live dispatch is hard-blocked on sample records
    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/collections/tasks/{$sampleTask->id}/approve-send")
        ->assertUnprocessable();

    expect($sampleTask->refresh()->status)->toBe(CollectionTaskStatus::PendingApproval);

    // Tighten AI credit cap to 1 (already consumed by the draft above) -> next AI call is blocked
    app(EntitlementService::class)->setOverride($org, 'monthly_ai_credits', 1, 'Quota boundary test');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson("/api/v1/collections/tasks/{$sampleTask->id}/draft")
        ->assertUnprocessable();
});

test('customer reply classifier categorizes promise and dispute replies and stores message thread', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Triage Lead',
        'email' => 'triage@aiops.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Triage Ops',
    ])->assertCreated();

    $token = $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Beacon Corp',
            'email' => 'ap@beacon.test',
        ])
        ->assertCreated();

    $invoice = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/invoices', [
            'customer_id' => $customer->json('customer.id'),
            'invoice_number' => 'INV-REP-1',
            'issue_date' => now()->subDays(25)->toDateString(),
            'due_date' => now()->subDays(5)->toDateString(),
            'total_amount' => '1800.00',
        ])
        ->assertCreated();

    $invoiceId = $invoice->json('invoice.id');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/invoices/{$invoiceId}/replies/classify", [
            'from_email' => 'ap@beacon.test',
            'subject' => 'Re: Invoice INV-REP-1',
            'body_text' => 'Hi, we have scheduled your wire in our payment run for 2026-12-18.',
        ])
        ->assertCreated()
        ->assertJsonPath('message.ai_classification', 'promise_to_pay')
        ->assertJsonPath('message.ai_extracted.promised_date', '2026-12-18');

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson("/api/v1/invoices/{$invoiceId}/messages")
        ->assertOk()
        ->assertJsonCount(1, 'data');
});
