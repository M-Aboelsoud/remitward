<?php

declare(strict_types=1);

namespace App\Domains\Ai\Services;

use App\Domains\Ai\Models\AiEvent;
use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\EmailMessage;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\AiEventStatus;
use App\Support\Enums\AiEventType;
use App\Support\Enums\AuditActorType;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\CollectionTone;
use App\Support\Enums\DisputeReason;
use App\Support\Enums\EmailDeliveryStatus;
use App\Support\Enums\EmailDirection;
use App\Support\Enums\ReplyClassification;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Structured JSON AI drafting and reply triage powered by Gemini,
 * with deterministic fallback templates so local/CI runs and provider outages degrade safely.
 */
final class GeminiCollectionAiService
{
    public function __construct(
        private readonly AiCreditService $creditService,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function generateDraft(
        Organization $organization,
        int $taskId,
        ?User $actor = null,
        ?Request $request = null,
    ): CollectionTask {
        $this->creditService->assertHasCredits($organization, 1);

        /** @var CollectionTask $task */
        $task = CollectionTask::query()
            ->with(['invoice.customer', 'rule'])
            ->where('organization_id', $organization->id)
            ->whereKey($taskId)
            ->firstOrFail();

        if (! in_array($task->status, [CollectionTaskStatus::PendingDraft, CollectionTaskStatus::PendingApproval], true)) {
            throw new DomainException("Cannot generate an AI draft for a task in '{$task->status->value}' status.");
        }

        $invoice = $task->invoice;
        $customer = $invoice?->customer;

        if (! $invoice instanceof Invoice || ! $customer instanceof Customer) {
            throw new DomainException('Task is missing its parent invoice or customer context.');
        }

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $daysOverdue = $invoice->daysOverdue($todayLocal);
        $formattedBalance = MoneyMath::toDisplay($invoice->outstanding_amount);
        $senderName = $organization->sender_name ?? "{$organization->name} Billing";

        $facts = [
            'organization_name' => $organization->name,
            'sender_name' => $senderName,
            'reply_to_email' => $organization->reply_to_email ?? (string) config('remitward.mail.default_from_email'),
            'customer_company' => $customer->company_name,
            'contact_name' => $customer->contact_name ?? 'Accounts Payable Team',
            'invoice_number' => $invoice->invoice_number,
            'currency' => $invoice->currency,
            'outstanding_amount' => $formattedBalance,
            'due_date' => $invoice->due_date->toDateString(),
            'days_overdue' => $daysOverdue,
            'tone' => $task->tone->value,
            'stage_name' => $task->rule->name ?? 'Payment Follow-Up',
            'description' => $invoice->description,
            'payment_instructions' => $organization->payment_instructions,
            'payment_link' => $organization->payment_link,
        ];

        $driver = (string) config('remitward.ai.driver', 'template');
        $apiKey = config('remitward.ai.gemini_api_key');
        $model = (string) config('remitward.ai.gemini_model', 'gemini-2.5-flash');

        $draft = null;
        $eventStatus = AiEventStatus::Succeeded;
        $provider = 'template';
        $promptTokens = 0;
        $completionTokens = 0;
        $errorMessage = null;

        if ($driver === 'gemini' && is_string($apiKey) && trim($apiKey) !== '') {
            $provider = 'gemini';
            try {
                $prompt = $this->buildDraftPrompt($facts);
                $geminiResult = $this->callGeminiJson($apiKey, $model, $prompt);
                $parsed = $geminiResult['data'];

                if (
                    isset($parsed['subject'], $parsed['body'])
                    && is_string($parsed['subject'])
                    && is_string($parsed['body'])
                    && trim($parsed['subject']) !== ''
                    && trim($parsed['body']) !== ''
                ) {
                    $draft = [
                        'subject' => trim($parsed['subject']),
                        'body' => trim($parsed['body']),
                        'rationale' => isset($parsed['rationale']) && is_string($parsed['rationale'])
                            ? trim($parsed['rationale'])
                            : 'Drafted by Gemini using verified invoice ledger context.',
                    ];
                    $promptTokens = $geminiResult['prompt_tokens'];
                    $completionTokens = $geminiResult['completion_tokens'];
                } else {
                    throw new DomainException('Gemini returned an incomplete JSON draft payload.');
                }
            } catch (Throwable $e) {
                $eventStatus = AiEventStatus::Fallback;
                $errorMessage = $e->getMessage();
            }
        }

        if ($draft === null) {
            $draft = $this->buildFallbackDraft($facts, $task->tone);
        }

        $estimatedCost = $this->estimateGeminiFlashCost($promptTokens, $completionTokens);

        AiEvent::query()->create([
            'organization_id' => $organization->id,
            'collection_task_id' => $task->id,
            'invoice_id' => $invoice->id,
            'user_id' => $actor?->id,
            'event_type' => AiEventType::DraftGeneration,
            'provider' => $provider,
            'model' => $provider === 'gemini' ? $model : 'deterministic-template-v1',
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
            'estimated_cost_usd' => $estimatedCost,
            'credits_used' => 1,
            'status' => $eventStatus,
            'output_json' => [
                'subject' => $draft['subject'],
                'rationale' => $draft['rationale'],
            ],
            'error_message' => $errorMessage,
        ]);

        $paymentHash = sha1(trim((string) ($organization->payment_instructions ?? '')).'|'.trim((string) ($organization->payment_link ?? '')));

        $task->draft_subject = $draft['subject'];
        $task->draft_body = $draft['body'];
        $task->ai_context_json = [
            'provider' => $provider,
            'model' => $provider === 'gemini' ? $model : 'deterministic-template-v1',
            'status' => $eventStatus->value,
            'rationale' => $draft['rationale'],
            'generated_at' => now()->toIso8601String(),
            'payment_details_hash' => $paymentHash,
        ];
        $task->status = CollectionTaskStatus::PendingApproval;
        $task->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_task.draft_generated',
            entityType: 'collection_task',
            entityId: $task->id,
            afterData: [
                'provider' => $provider,
                'status' => $eventStatus->value,
                'subject' => $draft['subject'],
            ],
            actorType: $actor !== null ? AuditActorType::User : AuditActorType::Ai,
            userId: $actor?->id,
            request: $request,
        );

        return $task->refresh();
    }

    public function classifyReply(
        Organization $organization,
        int $invoiceId,
        string $fromEmail,
        string $subject,
        string $bodyText,
        ?User $actor = null,
        ?Request $request = null,
    ): EmailMessage {
        $this->creditService->assertHasCredits($organization, 1);

        /** @var Invoice $invoice */
        $invoice = Invoice::query()
            ->with('customer')
            ->where('organization_id', $organization->id)
            ->whereKey($invoiceId)
            ->firstOrFail();

        $driver = (string) config('remitward.ai.driver', 'template');
        $apiKey = config('remitward.ai.gemini_api_key');
        $model = (string) config('remitward.ai.gemini_model', 'gemini-2.5-flash');

        $result = null;
        $eventStatus = AiEventStatus::Succeeded;
        $provider = 'template';
        $promptTokens = 0;
        $completionTokens = 0;
        $errorMessage = null;

        if ($driver === 'gemini' && is_string($apiKey) && trim($apiKey) !== '') {
            $provider = 'gemini';
            try {
                $prompt = $this->buildReplyClassificationPrompt($invoice, $subject, $bodyText);
                $geminiResult = $this->callGeminiJson($apiKey, $model, $prompt);
                $parsed = $geminiResult['data'];

                $classificationValue = isset($parsed['classification']) && is_string($parsed['classification'])
                    ? ReplyClassification::tryFrom($parsed['classification'])
                    : null;

                if ($classificationValue !== null && isset($parsed['summary']) && is_string($parsed['summary'])) {
                    $confidence = isset($parsed['confidence']) && is_numeric($parsed['confidence'])
                        ? max(0.0, min(1.0, (float) $parsed['confidence']))
                        : 0.85;

                    $result = [
                        'classification' => $classificationValue,
                        'confidence' => number_format($confidence, 3, '.', ''),
                        'summary' => trim($parsed['summary']),
                        'extracted' => [
                            'suggested_action' => isset($parsed['suggested_action']) && is_string($parsed['suggested_action'])
                                ? trim($parsed['suggested_action'])
                                : $this->defaultSuggestedAction($classificationValue),
                            'promised_date' => isset($parsed['promised_date']) && is_string($parsed['promised_date'])
                                ? $this->sanitizeDate($parsed['promised_date'])
                                : null,
                            'promised_amount' => isset($parsed['promised_amount']) && is_numeric($parsed['promised_amount'])
                                ? MoneyMath::toDisplay((string) $parsed['promised_amount'])
                                : null,
                            'dispute_reason' => isset($parsed['dispute_reason']) && is_string($parsed['dispute_reason'])
                                && DisputeReason::tryFrom($parsed['dispute_reason']) !== null
                                ? $parsed['dispute_reason']
                                : null,
                        ],
                    ];

                    $promptTokens = $geminiResult['prompt_tokens'];
                    $completionTokens = $geminiResult['completion_tokens'];
                } else {
                    throw new DomainException('Gemini returned an invalid reply classification payload.');
                }
            } catch (Throwable $e) {
                $eventStatus = AiEventStatus::Fallback;
                $errorMessage = $e->getMessage();
            }
        }

        if ($result === null) {
            $result = $this->classifyReplyDeterministically($invoice, $subject, $bodyText);
        }

        $message = EmailMessage::query()->create([
            'organization_id' => $organization->id,
            'customer_id' => $invoice->customer_id,
            'invoice_id' => $invoice->id,
            'direction' => EmailDirection::Inbound,
            'provider' => $provider,
            'from_email' => strtolower(trim($fromEmail)),
            'to_email' => $organization->reply_to_email ?? (string) config('remitward.mail.default_from_email'),
            'subject' => trim($subject),
            'body_text' => trim($bodyText),
            'status' => EmailDeliveryStatus::Received,
            'sent_by_user_id' => $actor?->id,
            'sent_at' => now(),
            'ai_classification' => $result['classification'],
            'ai_confidence' => $result['confidence'],
            'ai_summary' => $result['summary'],
            'ai_extracted_json' => $result['extracted'],
        ]);

        AiEvent::query()->create([
            'organization_id' => $organization->id,
            'invoice_id' => $invoice->id,
            'user_id' => $actor?->id,
            'event_type' => AiEventType::ReplyClassification,
            'provider' => $provider,
            'model' => $provider === 'gemini' ? $model : 'deterministic-classifier-v1',
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
            'estimated_cost_usd' => $this->estimateGeminiFlashCost($promptTokens, $completionTokens),
            'credits_used' => 1,
            'status' => $eventStatus,
            'output_json' => [
                'email_message_id' => $message->id,
                'classification' => $result['classification']->value,
                'confidence' => $result['confidence'],
            ],
            'error_message' => $errorMessage,
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'email.reply_classified',
            entityType: 'invoice',
            entityId: $invoice->id,
            afterData: [
                'email_message_id' => $message->id,
                'classification' => $result['classification']->value,
                'confidence' => $result['confidence'],
            ],
            actorType: $actor !== null ? AuditActorType::User : AuditActorType::Ai,
            userId: $actor?->id,
            request: $request,
        );

        return $message;
    }

    /**
     * @return array{data: array<string, mixed>, prompt_tokens: int, completion_tokens: int}
     */
    private function callGeminiJson(string $apiKey, string $model, string $prompt): array
    {
        $timeout = (int) config('remitward.ai.timeout_seconds', 20);
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent";

        $response = Http::timeout($timeout)
            ->withHeaders(['x-goog-api-key' => $apiKey])
            ->post($url, [
                'contents' => [
                    [
                        'role' => 'user',
                        'parts' => [['text' => $prompt]],
                    ],
                ],
                'generationConfig' => [
                    'temperature' => 0.3,
                    'responseMimeType' => 'application/json',
                ],
            ]);

        if (! $response->successful()) {
            throw new DomainException("Gemini API error ({$response->status()}).");
        }

        $json = $response->json();

        if (! is_array($json)) {
            throw new DomainException('Gemini API returned a non-JSON response.');
        }

        $text = $json['candidates'][0]['content']['parts'][0]['text'] ?? null;

        if (! is_string($text) || trim($text) === '') {
            throw new DomainException('Gemini API returned empty candidate text.');
        }

        $decoded = json_decode($text, true);

        if (! is_array($decoded)) {
            throw new DomainException('Gemini candidate text was not valid JSON.');
        }

        $usage = is_array($json['usageMetadata'] ?? null) ? $json['usageMetadata'] : [];

        return [
            'data' => $decoded,
            'prompt_tokens' => (int) ($usage['promptTokenCount'] ?? 0),
            'completion_tokens' => (int) ($usage['candidatesTokenCount'] ?? 0),
        ];
    }

    /**
     * @param  array<string, mixed>  $facts
     */
    private function buildDraftPrompt(array $facts): string
    {
        $encodedFacts = json_encode($facts, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

        return <<<PROMPT
You are a senior B2B accounts receivable specialist drafting a concise, relationship-preserving collection email on behalf of {$facts['organization_name']}.
Rules:
- Use ONLY the exact monetary figures, currency, invoice number, and due date supplied in the JSON facts below. Never invent discounts, late fees, or bank details not listed.
- Match the requested tone ({$facts['tone']}) strictly without being rude or robotic.
- Keep the email plain text, crisp, under 160 words, with a clear call to action asking for payment confirmation or remittance status.
- Return STRICT JSON with exactly three string keys: "subject", "body", and "rationale" (1 short sentence explaining your tone/framing choice).
- If "payment_instructions" or "payment_link" is non-null in the JSON facts, include those exact settlement instructions concisely near the closing.
VERIFIED INVOICE FACTS:
{$encodedFacts}
PROMPT;
    }

    private function buildReplyClassificationPrompt(Invoice $invoice, string $subject, string $bodyText): string
    {
        $balance = MoneyMath::toDisplay($invoice->outstanding_amount);

        return <<<PROMPT
Classify the following incoming B2B customer email reply regarding invoice {$invoice->invoice_number} (outstanding: {$invoice->currency} {$balance}, due {$invoice->due_date->toDateString()}).
Allowed "classification" values: promise_to_pay, dispute, already_paid, request_invoice_copy, out_of_office, other.
Allowed "dispute_reason" values (or null): pricing_mismatch, missing_po, service_quality, already_paid, other.
Return STRICT JSON with keys:
- "classification" (string, one of the allowed values)
- "confidence" (number between 0 and 1)
- "summary" (string, 1 concise sentence)
- "suggested_action" (string, brief next step for finance team)
- "promised_date" (YYYY-MM-DD string or null)
- "promised_amount" (numeric string or null)
- "dispute_reason" (string or null)

SUBJECT: {$subject}
BODY:
{$bodyText}
PROMPT;
    }

    /**
     * @param  array<string, mixed>  $facts
     * @return array{subject: string, body: string, rationale: string}
     */
    private function buildFallbackDraft(array $facts, CollectionTone $tone): array
    {
        $paymentLines = [];
        if (is_string($facts['payment_instructions'] ?? null) && trim($facts['payment_instructions']) !== '') {
            $paymentLines[] = 'Payment details: '.trim($facts['payment_instructions']);
        }
        if (is_string($facts['payment_link'] ?? null) && trim($facts['payment_link']) !== '') {
            $paymentLines[] = 'Online payment link: '.trim($facts['payment_link']);
        }
        $settlementBlock = $paymentLines !== [] ? "\n\n".implode("\n", $paymentLines) : '';
        $inv = (string) $facts['invoice_number'];
        $amount = "{$facts['currency']} {$facts['outstanding_amount']}";
        $due = (string) $facts['due_date'];
        $contact = (string) $facts['contact_name'];
        $sender = (string) $facts['sender_name'];
        $daysOverdue = (int) $facts['days_overdue'];

        return match ($tone) {
            CollectionTone::Friendly => [
                'subject' => "Friendly reminder: Invoice {$inv} ({$amount}) due {$due}",
                'body' => "Hi {$contact},\n\nHope your week is going well. This is a quick courtesy reminder that invoice {$inv} for {$amount} is scheduled for payment on {$due}.\n\nIf you need a copy of the invoice or any supporting paperwork ahead of your payment run, just reply directly to this email.{$settlementBlock}\n\nBest regards,\n{$sender}",
                'rationale' => 'Warm pre-due courtesy check-in designed to surface missing paperwork before the due date.',
            ],
            CollectionTone::Professional => [
                'subject' => "Payment follow-up: Invoice {$inv} ({$amount})",
                'body' => "Hello {$contact},\n\nI am writing to follow up on invoice {$inv} for {$amount}, which was due on {$due}".($daysOverdue > 0 ? " ({$daysOverdue} days ago)" : '').".\n\nCould you please confirm the scheduled payment date or share remittance details if payment has already been initiated?{$settlementBlock}\n\nThank you,\n{$sender}",
                'rationale' => 'Clear, neutral B2B accounts payable follow-up requesting either a remittance date or confirmation.',
            ],
            CollectionTone::Firm => [
                'subject' => "Action required: Overdue Invoice {$inv} — {$amount}",
                'body' => "Hello {$contact},\n\nOur records show invoice {$inv} for {$amount} remains unpaid {$daysOverdue} days past its {$due} due date.\n\nPlease prioritize settlement this week and reply with the expected wire date or remittance confirmation. If there is a billing query holding up approval, let us know immediately so we can resolve it.{$settlementBlock}\n\nRegards,\n{$sender}",
                'rationale' => 'Firm overdue reminder emphasizing immediate settlement while inviting rapid dispute resolution.',
            ],
            CollectionTone::Escalation => [
                'subject' => "Urgent escalation review: Invoice {$inv} ({$daysOverdue} days overdue)",
                'body' => "Hello {$contact},\n\nInvoice {$inv} for {$amount} is now {$daysOverdue} days past due (original due date: {$due}) and has been flagged for management escalation review.\n\nPlease arrange immediate payment or confirm a concrete settlement date within 48 hours so we can keep your account in good standing.\n\nSincerely,\n{$sender}",
                'rationale' => 'Direct executive escalation requesting a binding settlement commitment within 48 hours.',
            ],
        };
    }

    /**
     * Deterministic fallback reply classifier when running without live Gemini keys.
     *
     * @return array{classification: ReplyClassification, confidence: string, summary: string, extracted: array<string, mixed>}
     */
    private function classifyReplyDeterministically(Invoice $invoice, string $subject, string $bodyText): array
    {
        $haystack = strtolower("{$subject}\n{$bodyText}");
        $extractedDate = null;

        if (preg_match('/\b(20\d{2}-\d{2}-\d{2})\b/', $bodyText, $match) === 1) {
            $extractedDate = $this->sanitizeDate($match[1]);
        }

        if (str_contains($haystack, 'out of office') || str_contains($haystack, 'auto-reply') || str_contains($haystack, 'on leave')) {
            $type = ReplyClassification::OutOfOffice;
            $summary = 'Contact is currently out of office; consider routing to a backup AP contact.';
            $disputeReason = null;
        } elseif (str_contains($haystack, 'already paid') || str_contains($haystack, 'wire sent') || str_contains($haystack, 'remittance') || str_contains($haystack, 'transferred')) {
            $type = ReplyClassification::AlreadyPaid;
            $summary = 'Customer indicates payment has already been sent; verify bank receipt before following up.';
            $disputeReason = null;
        } elseif (str_contains($haystack, 'dispute') || str_contains($haystack, 'incorrect') || str_contains($haystack, 'wrong amount') || str_contains($haystack, 'missing po') || str_contains($haystack, 'purchase order')) {
            $type = ReplyClassification::Dispute;
            $summary = 'Customer raised a billing or PO discrepancy requiring dispute review.';
            $disputeReason = (str_contains($haystack, 'po') || str_contains($haystack, 'purchase order'))
                ? DisputeReason::MissingPo->value
                : DisputeReason::PricingMismatch->value;
        } elseif (str_contains($haystack, 'copy') || str_contains($haystack, 'resend invoice') || str_contains($haystack, 'pdf')) {
            $type = ReplyClassification::RequestInvoiceCopy;
            $summary = 'Customer requested another copy of the invoice document.';
            $disputeReason = null;
        } elseif (str_contains($haystack, 'will pay') || str_contains($haystack, 'scheduled') || str_contains($haystack, 'payment run') || str_contains($haystack, 'friday') || str_contains($haystack, 'next week') || $extractedDate !== null) {
            $type = ReplyClassification::PromiseToPay;
            $summary = 'Customer committed to a scheduled payment date; log a payment promise to pause nudges.';
            $disputeReason = null;
        } else {
            $type = ReplyClassification::Other;
            $summary = 'General customer reply logged for manual finance review.';
            $disputeReason = null;
        }

        return [
            'classification' => $type,
            'confidence' => '0.820',
            'summary' => $summary,
            'extracted' => [
                'suggested_action' => $this->defaultSuggestedAction($type),
                'promised_date' => $type === ReplyClassification::PromiseToPay ? $extractedDate : null,
                'promised_amount' => $type === ReplyClassification::PromiseToPay ? MoneyMath::toDisplay($invoice->outstanding_amount) : null,
                'dispute_reason' => $disputeReason,
            ],
        ];
    }

    private function defaultSuggestedAction(ReplyClassification $type): string
    {
        return match ($type) {
            ReplyClassification::PromiseToPay => 'Log a Payment Promise to automatically pause reminders until the committed date.',
            ReplyClassification::Dispute => 'Open a structured Dispute to freeze reminders until the discrepancy is resolved.',
            ReplyClassification::AlreadyPaid => 'Verify bank statement and post the receipt in the Payment Ledger.',
            ReplyClassification::RequestInvoiceCopy => 'Re-send the invoice PDF and confirm receipt with AP.',
            ReplyClassification::OutOfOffice => 'Follow up with secondary billing contact or postpone until return.',
            ReplyClassification::Other => 'Review reply and respond directly from billing inbox.',
        };
    }

    private function sanitizeDate(string $candidate): ?string
    {
        try {
            return Carbon::parse($candidate)->toDateString();
        } catch (Throwable) {
            return null;
        }
    }

    private function estimateGeminiFlashCost(int $promptTokens, int $completionTokens): string
    {
        if ($promptTokens === 0 && $completionTokens === 0) {
            return '0.000000';
        }

        // Approximate Gemini Flash blended API token pricing (USD per 1M tokens)
        $cost = (($promptTokens / 1_000_000) * 0.15) + (($completionTokens / 1_000_000) * 0.60);

        return number_format($cost, 6, '.', '');
    }
}
