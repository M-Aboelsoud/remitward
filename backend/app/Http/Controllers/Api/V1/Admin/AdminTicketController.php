<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Domains\Admin\Services\PlatformAuditLogger;
use App\Domains\Support\Models\SupportTicket;
use App\Domains\Support\Models\SupportTicketMessage;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Mail\TransactionalMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class AdminTicketController extends Controller
{
    public function __construct(
        private readonly PlatformAuditLogger $platformAudit,
        private readonly TransactionalMailService $mailService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $status = trim((string) $request->query('status', ''));
        $priority = trim((string) $request->query('priority', ''));
        $search = trim((string) $request->query('search', ''));

        $query = SupportTicket::query()
            ->with('organization:id,name')
            ->withCount('messages')
            ->orderByRaw("CASE status WHEN 'open' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'waiting_on_customer' THEN 3 ELSE 4 END")
            ->orderByDesc('updated_at');

        if ($status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }

        if ($priority !== '' && $priority !== 'all') {
            $query->where('priority', $priority);
        }

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('ticket_number', 'like', "%{$search}%")
                    ->orWhere('subject', 'like', "%{$search}%")
                    ->orWhere('requester_email', 'like', "%{$search}%")
                    ->orWhere('requester_name', 'like', "%{$search}%");
            });
        }

        $tickets = $query->limit(100)->get()->map(static fn (SupportTicket $t): array => [
            'id' => $t->id,
            'ticket_number' => $t->ticket_number,
            'organization_id' => $t->organization_id,
            'organization_name' => $t->organization?->name,
            'user_id' => $t->user_id,
            'requester_name' => $t->requester_name,
            'requester_email' => $t->requester_email,
            'source' => $t->source,
            'category' => $t->category,
            'priority' => $t->priority,
            'status' => $t->status,
            'subject' => $t->subject,
            'messages_count' => (int) ($t->getAttribute('messages_count') ?? 0),
            'created_at' => $t->created_at->toIso8601String(),
            'updated_at' => $t->updated_at->toIso8601String(),
        ]);

        return response()->json(['tickets' => $tickets]);
    }

    public function show(int $ticketId): JsonResponse
    {
        $ticket = SupportTicket::query()
            ->with(['organization', 'user:id,name,email,email_verified_at,suspended_at'])
            ->findOrFail($ticketId);

        $messages = $ticket->messages()->get()->map(static fn (SupportTicketMessage $m): array => [
            'id' => $m->id,
            'author_name' => $m->author_name,
            'author_type' => $m->author_type,
            'is_internal_note' => $m->is_internal_note,
            'body' => $m->body,
            'created_at' => $m->created_at->toIso8601String(),
        ]);

        return response()->json([
            'ticket' => [
                'id' => $ticket->id,
                'ticket_number' => $ticket->ticket_number,
                'organization_id' => $ticket->organization_id,
                'organization_name' => $ticket->organization?->name,
                'user_id' => $ticket->user_id,
                'requester_name' => $ticket->requester_name,
                'requester_email' => $ticket->requester_email,
                'source' => $ticket->source,
                'category' => $ticket->category,
                'priority' => $ticket->priority,
                'status' => $ticket->status,
                'subject' => $ticket->subject,
                'page_url' => $ticket->page_url,
                'created_at' => $ticket->created_at->toIso8601String(),
                'resolved_at' => $ticket->resolved_at?->toIso8601String(),
            ],
            'messages' => $messages,
        ]);
    }

    public function update(Request $request, int $ticketId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $ticket = SupportTicket::query()->findOrFail($ticketId);

        $validated = $request->validate([
            'status' => ['sometimes', 'string', Rule::in(['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'])],
            'priority' => ['sometimes', 'string', Rule::in(['low', 'normal', 'high', 'urgent'])],
        ]);

        if (isset($validated['status'])) {
            $ticket->status = $validated['status'];
            $ticket->resolved_at = in_array($validated['status'], ['resolved', 'closed'], true) ? now() : null;
        }

        if (isset($validated['priority'])) {
            $ticket->priority = $validated['priority'];
        }

        $ticket->assigned_admin_id = $admin->id;
        $ticket->save();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.ticket.updated',
            targetType: 'support_ticket',
            targetId: $ticket->id,
            metadata: $validated,
            request: $request,
        );

        return response()->json([
            'ticket' => [
                'id' => $ticket->id,
                'status' => $ticket->status,
                'priority' => $ticket->priority,
                'resolved_at' => $ticket->resolved_at?->toIso8601String(),
            ],
        ]);
    }

    public function reply(Request $request, int $ticketId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $ticket = SupportTicket::query()->findOrFail($ticketId);

        $validated = $request->validate([
            'body' => ['required', 'string', 'min:2', 'max:5000'],
            'is_internal_note' => ['sometimes', 'boolean'],
            'next_status' => ['nullable', 'string', Rule::in(['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'])],
        ]);

        $isInternal = (bool) ($validated['is_internal_note'] ?? false);

        $message = DB::transaction(static function () use ($ticket, $admin, $validated, $isInternal): SupportTicketMessage {
            $msg = SupportTicketMessage::query()->create([
                'support_ticket_id' => $ticket->id,
                'author_user_id' => $admin->id,
                'author_name' => $admin->name,
                'author_type' => 'admin',
                'is_internal_note' => $isInternal,
                'body' => trim($validated['body']),
            ]);

            $nextStatus = $validated['next_status'] ?? ($isInternal ? $ticket->status : 'waiting_on_customer');
            $ticket->forceFill([
                'status' => $nextStatus,
                'assigned_admin_id' => $admin->id,
                'resolved_at' => in_array($nextStatus, ['resolved', 'closed'], true) ? now() : null,
            ])->save();

            return $msg;
        });

        if (! $isInternal) {
            $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');

            $this->mailService->send(
                toEmail: $ticket->requester_email,
                subject: "Re: [{$ticket->ticket_number}] {$ticket->subject}",
                heading: "Update on your support request ({$ticket->ticket_number})",
                bodyText: "Hello {$ticket->requester_name},\n\n{$validated['body']}",
                ctaLabel: $ticket->user_id !== null ? 'View Ticket in RemitWard' : null,
                ctaUrl: $ticket->user_id !== null ? "{$frontendUrl}/support" : null,
            );
        }

        return response()->json([
            'message' => [
                'id' => $message->id,
                'author_name' => $message->author_name,
                'author_type' => $message->author_type,
                'is_internal_note' => $message->is_internal_note,
                'body' => $message->body,
                'created_at' => $message->created_at->toIso8601String(),
            ],
            'status' => $ticket->refresh()->status,
        ], 201);
    }
}
