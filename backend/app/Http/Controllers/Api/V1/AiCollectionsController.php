<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Ai\Services\AiCreditService;
use App\Domains\Ai\Services\GeminiCollectionAiService;
use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\EmailMessage;
use App\Domains\Collections\Services\CollectionDispatchService;
use App\Domains\Invoices\Models\Invoice;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AiCollectionsController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly AiCreditService $creditService,
        private readonly GeminiCollectionAiService $aiService,
        private readonly CollectionDispatchService $dispatchService,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function usage(): JsonResponse
    {
        return response()->json([
            'usage' => $this->creditService->usage($this->tenantContext->organization()),
        ]);
    }

    public function generateDraft(Request $request, int $taskId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        try {
            $task = $this->aiService->generateDraft(
                organization: $this->tenantContext->organization(),
                taskId: $taskId,
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'task' => $this->serializeTaskDraft($task),
            'usage' => $this->creditService->usage($this->tenantContext->organization()),
        ]);
    }

    public function generateBatchDrafts(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $limit = min(max((int) $request->input('limit', 10), 1), 10);

        $tasks = CollectionTask::query()
            ->where('organization_id', $organization->id)
            ->where('status', CollectionTaskStatus::PendingDraft->value)
            ->orderBy('scheduled_for')
            ->orderBy('id')
            ->limit($limit)
            ->get();

        $generated = 0;
        $failed = 0;
        $lastError = null;

        foreach ($tasks as $task) {
            try {
                $this->aiService->generateDraft($organization, $task->id, $actor, $request);
                $generated++;
            } catch (DomainException $e) {
                $failed++;
                $lastError = $e->getMessage();

                if (str_contains($lastError, 'Monthly AI credit limit')) {
                    break;
                }
            }
        }

        return response()->json([
            'summary' => [
                'generated' => $generated,
                'failed' => $failed,
                'last_error' => $lastError,
            ],
            'usage' => $this->creditService->usage($organization),
        ]);
    }

    public function updateDraft(Request $request, int $taskId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'draft_subject' => ['required', 'string', 'min:3', 'max:255'],
            'draft_body' => ['required', 'string', 'min:10', 'max:5000'],
        ]);

        $organization = $this->tenantContext->organization();
        $task = CollectionTask::query()->findOrFail($taskId);

        if (! in_array($task->status, [CollectionTaskStatus::PendingDraft, CollectionTaskStatus::PendingApproval], true)) {
            return response()->json([
                'message' => "Cannot edit a draft for a task in '{$task->status->value}' status.",
            ], 422);
        }

        $task->draft_subject = trim($validated['draft_subject']);
        $task->draft_body = trim($validated['draft_body']);
        $task->status = CollectionTaskStatus::PendingApproval;
        $task->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_task.draft_edited',
            entityType: 'collection_task',
            entityId: $task->id,
            afterData: ['subject' => $task->draft_subject],
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['task' => $this->serializeTaskDraft($task)]);
    }

    public function approveAndSend(Request $request, int $taskId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'draft_subject' => ['sometimes', 'nullable', 'string', 'max:255'],
            'draft_body' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ]);

        try {
            $result = $this->dispatchService->approveAndSend(
                organization: $this->tenantContext->organization(),
                taskId: $taskId,
                editedSubject: $validated['draft_subject'] ?? null,
                editedBody: $validated['draft_body'] ?? null,
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'task' => $this->serializeTaskDraft($result['task']),
            'message' => $this->serializeMessage($result['message']),
        ]);
    }

    public function invoiceMessages(int $invoiceId): JsonResponse
    {
        $invoice = Invoice::query()->findOrFail($invoiceId);

        $messages = EmailMessage::query()
            ->with('sentBy:id,name')
            ->where('invoice_id', $invoice->id)
            ->orderByDesc('id')
            ->limit(50)
            ->get()
            ->map(fn (EmailMessage $msg): array => $this->serializeMessage($msg))
            ->values();

        return response()->json(['data' => $messages]);
    }

    public function classifyReply(Request $request, int $invoiceId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'from_email' => ['required', 'email', 'max:255'],
            'subject' => ['required', 'string', 'max:255'],
            'body_text' => ['required', 'string', 'min:5', 'max:10000'],
        ]);

        try {
            $message = $this->aiService->classifyReply(
                organization: $this->tenantContext->organization(),
                invoiceId: $invoiceId,
                fromEmail: $validated['from_email'],
                subject: $validated['subject'],
                bodyText: $validated['body_text'],
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $message->load('sentBy:id,name');

        return response()->json([
            'message' => $this->serializeMessage($message),
            'usage' => $this->creditService->usage($this->tenantContext->organization()),
        ], 201);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTaskDraft(CollectionTask $task): array
    {
        return [
            'id' => $task->id,
            'status' => $task->status->value,
            'draft_subject' => $task->draft_subject,
            'draft_body' => $task->draft_body,
            'ai_rationale' => is_array($task->ai_context_json) && is_string($task->ai_context_json['rationale'] ?? null)
                ? $task->ai_context_json['rationale']
                : null,
            'ai_provider' => is_array($task->ai_context_json) && is_string($task->ai_context_json['provider'] ?? null)
                ? $task->ai_context_json['provider']
                : null,
            'approved_at' => $task->approved_at?->toIso8601String(),
            'sent_at' => $task->sent_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeMessage(EmailMessage $msg): array
    {
        return [
            'id' => $msg->id,
            'invoice_id' => $msg->invoice_id,
            'collection_task_id' => $msg->collection_task_id,
            'direction' => $msg->direction->value,
            'provider' => $msg->provider,
            'provider_message_id' => $msg->provider_message_id,
            'from_email' => $msg->from_email,
            'to_email' => $msg->to_email,
            'subject' => $msg->subject,
            'body_text' => $msg->body_text,
            'status' => $msg->status->value,
            'sent_by' => $msg->sentBy->name ?? 'System',
            'sent_at' => $msg->sent_at?->toIso8601String(),
            'delivered_at' => $msg->delivered_at?->toIso8601String(),
            'bounced_at' => $msg->bounced_at?->toIso8601String(),
            'ai_classification' => $msg->ai_classification?->value,
            'ai_confidence' => $msg->ai_confidence,
            'ai_summary' => $msg->ai_summary,
            'ai_extracted' => $msg->ai_extracted_json,
            'created_at' => $msg->created_at?->toIso8601String(),
        ];
    }
}
