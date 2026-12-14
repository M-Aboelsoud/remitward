<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\EmailMessage;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\EmailDeliveryStatus;
use App\Support\Enums\EmailDirection;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Human-in-the-loop approval & live email dispatch engine.
 * Re-validates SuppressionGuard immediately before calling Resend so paid,
 * disputed, paused, promised, or sample invoices are blocked at the last millisecond.
 */
final class CollectionDispatchService
{
    public function __construct(
        private readonly SuppressionGuard $suppressionGuard,
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * @return array{task: CollectionTask, message: EmailMessage}
     */
    public function approveAndSend(
        Organization $organization,
        int $taskId,
        ?string $editedSubject,
        ?string $editedBody,
        User $actor,
        ?Request $request = null,
    ): array {
        if (
            config('remitward.mail.require_verified_email_for_dispatch', false) === true
            && $actor->email_verified_at === null
        ) {
            throw new DomainException('Please verify your account email address before sending live collection reminders.');
        }
        /** @var CollectionTask $task */
        $task = CollectionTask::query()
            ->with(['invoice.customer'])
            ->where('organization_id', $organization->id)
            ->whereKey($taskId)
            ->firstOrFail();

        if (! in_array($task->status, [CollectionTaskStatus::PendingApproval, CollectionTaskStatus::Approved], true)) {
            throw new DomainException("Task must have a generated draft awaiting approval before sending (current: '{$task->status->value}').");
        }

        $invoice = $task->invoice;
        $customer = $invoice?->customer;

        if (! $invoice instanceof Invoice || ! $customer instanceof Customer) {
            throw new DomainException('Collection task is missing its parent invoice or customer.');
        }

        $subject = trim($editedSubject ?? $task->draft_subject ?? '');
        $body = trim($editedBody ?? $task->draft_body ?? '');

        if ($subject === '' || $body === '') {
            throw new DomainException('Email subject and body are required before approving and sending.');
        }

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $decision = $this->suppressionGuard->evaluate($invoice, $todayLocal, forLiveDispatch: true);

        if (! $decision->allowed) {
            if ($decision->reasonCode !== 'sample_data_blocked') {
                $task->status = CollectionTaskStatus::Suppressed;
                $task->suppression_reason = $decision->reasonCode;
                $task->save();
            }

            throw new DomainException($decision->message ?? 'Dispatch blocked by suppression guardrails.');
        }

        $recipientEmail = trim((string) $customer->email);
        $fromEmail = (string) config('remitward.mail.default_from_email', 'billing@remitward.com');
        $fromName = $organization->sender_name ?? (string) config('remitward.mail.default_from_name', 'RemitWard Billing');
        $replyTo = $organization->reply_to_email ?? $fromEmail;
        $driver = (string) config('remitward.mail.driver', 'log');

        $providerMessageId = null;

        if ($driver === 'resend') {
            $apiKey = config('remitward.mail.resend_api_key');

            if (! is_string($apiKey) || trim($apiKey) === '') {
                throw new DomainException('Resend API key is not configured for live mail dispatch.');
            }

            $response = Http::timeout(15)
                ->withToken($apiKey)
                ->post('https://api.resend.com/emails', [
                    'from' => "{$fromName} <{$fromEmail}>",
                    'to' => [$recipientEmail],
                    'reply_to' => $replyTo,
                    'subject' => $subject,
                    'text' => $body,
                    'tags' => [
                        ['name' => 'organization_id', 'value' => (string) $organization->id],
                        ['name' => 'invoice_id', 'value' => (string) $invoice->id],
                        ['name' => 'task_id', 'value' => (string) $task->id],
                    ],
                ]);

            if (! $response->successful()) {
                $task->status = CollectionTaskStatus::Failed;
                $task->suppression_reason = 'resend_dispatch_failed';
                $task->save();

                throw new DomainException("Resend rejected dispatch ({$response->status()}).");
            }

            $json = $response->json();
            $providerMessageId = is_array($json) && is_string($json['id'] ?? null)
                ? $json['id']
                : null;
        } else {
            $providerMessageId = 'log_'.Str::uuid()->toString();
            Log::info('RemitWard simulated outbound collection email', [
                'organization_id' => $organization->id,
                'invoice_number' => $invoice->invoice_number,
                'to' => $recipientEmail,
                'subject' => $subject,
                'provider_message_id' => $providerMessageId,
            ]);
        }

        $now = now();

        $task->draft_subject = $subject;
        $task->draft_body = $body;
        $task->approved_by_user_id = $actor->id;
        $task->approved_at = $now;
        $task->sent_at = $now;
        $task->status = CollectionTaskStatus::Sent;
        $task->save();

        $message = EmailMessage::query()->create([
            'organization_id' => $organization->id,
            'customer_id' => $customer->id,
            'invoice_id' => $invoice->id,
            'collection_task_id' => $task->id,
            'direction' => EmailDirection::Outbound,
            'provider' => $driver,
            'provider_message_id' => $providerMessageId,
            'from_email' => $fromEmail,
            'to_email' => $recipientEmail,
            'reply_to_email' => $replyTo,
            'subject' => $subject,
            'body_text' => $body,
            'status' => EmailDeliveryStatus::Sent,
            'sent_by_user_id' => $actor->id,
            'sent_at' => $now,
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_task.sent',
            entityType: 'collection_task',
            entityId: $task->id,
            afterData: [
                'email_message_id' => $message->id,
                'provider' => $driver,
                'provider_message_id' => $providerMessageId,
                'to' => $recipientEmail,
                'subject' => $subject,
            ],
            userId: $actor->id,
            request: $request,
        );

        return ['task' => $task, 'message' => $message];
    }
}
