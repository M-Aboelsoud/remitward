<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Domains\Support\Models\SupportTicket;
use App\Domains\Support\Models\SupportTicketMessage;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\OrganizationRole;
use App\Support\Mail\TransactionalMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class SupportTicketController extends Controller
{
    public const CATEGORIES = [
        'billing',
        'workspace',
        'membership',
        'technical',
        'custom_solution',
        'other',
    ];

    public function __construct(
        private readonly TransactionalMailService $mailService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $adminOrgIds = OrganizationMembership::query()
            ->where('user_id', $user->id)
            ->whereIn('role', [OrganizationRole::Owner->value, OrganizationRole::Admin->value])
            ->pluck('organization_id')
            ->all();

        $tickets = SupportTicket::query()
            ->with('organization:id,name')
            ->withCount(['messages as public_messages_count' => static fn ($q) => $q->where('is_internal_note', false)])
            ->where(static function ($q) use ($user, $adminOrgIds): void {
                $q->where('user_id', $user->id);
                if ($adminOrgIds !== []) {
                    $q->orWhereIn('organization_id', $adminOrgIds);
                }
            })
            ->orderByDesc('updated_at')
            ->limit(100)
            ->get()
            ->map(static fn (SupportTicket $t): array => [
                'id' => $t->id,
                'ticket_number' => $t->ticket_number,
                'organization_id' => $t->organization_id,
                'organization_name' => $t->organization?->name,
                'category' => $t->category,
                'priority' => $t->priority,
                'status' => $t->status,
                'subject' => $t->subject,
                'messages_count' => (int) ($t->getAttribute('public_messages_count') ?? 0),
                'created_at' => $t->created_at->toIso8601String(),
                'updated_at' => $t->updated_at->toIso8601String(),
                'resolved_at' => $t->resolved_at?->toIso8601String(),
            ]);

        return response()->json(['tickets' => $tickets]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'category' => ['required', 'string', Rule::in(self::CATEGORIES)],
            'priority' => ['sometimes', 'string', Rule::in(['low', 'normal', 'high', 'urgent'])],
            'subject' => ['required', 'string', 'min:4', 'max:200'],
            'message' => ['required', 'string', 'min:10', 'max:4000'],
            'page_url' => ['nullable', 'string', 'max:500'],
            'organization_id' => ['nullable', 'integer'],
        ]);

        // Attach active workspace only if the user actually belongs to it
        $rawOrgId = $validated['organization_id'] ?? $request->header('X-Organization-Id');
        $organization = null;

        if (is_numeric($rawOrgId)) {
            $orgId = (int) $rawOrgId;
            $isMember = OrganizationMembership::query()
                ->where('user_id', $user->id)
                ->where('organization_id', $orgId)
                ->exists();

            if ($isMember) {
                $organization = Organization::query()->find($orgId);
            }
        }

        $activeCount = SupportTicket::query()
            ->where('user_id', $user->id)
            ->whereIn('status', ['open', 'in_progress', 'waiting_on_customer'])
            ->count();

        if ($activeCount >= 5) {
            return response()->json([
                'message' => 'You already have 5 active support tickets. Please reply to an existing ticket or close resolved ones before opening another.',
            ], 429);
        }

        /** @var SupportTicket $ticket */
        $ticket = DB::transaction(static function () use ($user, $organization, $validated): SupportTicket {
            $created = SupportTicket::query()->create([
                'ticket_number' => SupportTicket::generateTicketNumber(),
                'organization_id' => $organization?->id,
                'user_id' => $user->id,
                'requester_name' => $user->name,
                'requester_email' => $user->email,
                'source' => 'in_app',
                'category' => $validated['category'],
                'priority' => $validated['priority'] ?? 'normal',
                'status' => 'open',
                'subject' => trim($validated['subject']),
                'page_url' => isset($validated['page_url']) ? trim($validated['page_url']) : null,
            ]);

            SupportTicketMessage::query()->create([
                'support_ticket_id' => $created->id,
                'author_user_id' => $user->id,
                'author_name' => $user->name,
                'author_type' => 'customer',
                'is_internal_note' => false,
                'body' => trim($validated['message']),
            ]);

            return $created;
        });

        $supportEmail = (string) config('remitward.mail.support_email', 'hello@remitward.com');
        $orgLabel = $organization !== null ? "{$organization->name} (#{$organization->id})" : 'No active workspace';

        $this->mailService->send(
            toEmail: $supportEmail,
            subject: "[{$ticket->ticket_number}] {$ticket->subject}",
            heading: "New in-app support ticket ({$ticket->ticket_number})",
            bodyText: "From: {$user->name} ({$user->email})\nWorkspace: {$orgLabel}\nCategory: {$ticket->category} · Priority: {$ticket->priority}\n\n{$validated['message']}",
            replyTo: $user->email,
        );

        return response()->json([
            'ticket' => [
                'id' => $ticket->id,
                'ticket_number' => $ticket->ticket_number,
                'status' => $ticket->status,
                'subject' => $ticket->subject,
                'created_at' => $ticket->created_at->toIso8601String(),
            ],
        ], 201);
    }

    public function show(Request $request, int $ticketId): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $ticket = $this->findAuthorizedTicket($user, $ticketId);

        $messages = $ticket->messages()
            ->where('is_internal_note', false)
            ->get()
            ->map(static fn (SupportTicketMessage $m): array => [
                'id' => $m->id,
                'author_name' => $m->author_name,
                'author_type' => $m->author_type,
                'body' => $m->body,
                'created_at' => $m->created_at->toIso8601String(),
            ]);

        return response()->json([
            'ticket' => [
                'id' => $ticket->id,
                'ticket_number' => $ticket->ticket_number,
                'organization_name' => $ticket->organization?->name,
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

    public function reply(Request $request, int $ticketId): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $ticket = $this->findAuthorizedTicket($user, $ticketId);

        if ($ticket->status === 'closed') {
            return response()->json([
                'message' => 'This ticket is permanently closed. Please open a new support ticket if you need further assistance.',
            ], 422);
        }

        $recentCustomerReply = SupportTicketMessage::query()
            ->where('support_ticket_id', $ticket->id)
            ->where('author_user_id', $user->id)
            ->where('created_at', '>=', now()->subSeconds(10))
            ->exists();

        if ($recentCustomerReply) {
            return response()->json([
                'message' => 'Please wait a few seconds before posting another reply.',
            ], 429);
        }

        $validated = $request->validate([
            'body' => ['required', 'string', 'min:2', 'max:4000'],
        ]);

        $message = DB::transaction(static function () use ($ticket, $user, $validated): SupportTicketMessage {
            $msg = SupportTicketMessage::query()->create([
                'support_ticket_id' => $ticket->id,
                'author_user_id' => $user->id,
                'author_name' => $user->name,
                'author_type' => 'customer',
                'is_internal_note' => false,
                'body' => trim($validated['body']),
            ]);

            if (in_array($ticket->status, ['waiting_on_customer', 'resolved'], true)) {
                $ticket->forceFill([
                    'status' => 'open',
                    'resolved_at' => null,
                ])->save();
            } else {
                $ticket->touch();
            }

            return $msg;
        });

        return response()->json([
            'message' => [
                'id' => $message->id,
                'author_name' => $message->author_name,
                'author_type' => $message->author_type,
                'body' => $message->body,
                'created_at' => $message->created_at->toIso8601String(),
            ],
            'status' => $ticket->refresh()->status,
        ], 201);
    }

    public function close(Request $request, int $ticketId): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $ticket = $this->findAuthorizedTicket($user, $ticketId);

        if ($ticket->status === 'closed') {
            return response()->json([
                'message' => 'This ticket is already closed.',
                'status' => 'closed',
            ]);
        }

        DB::transaction(static function () use ($ticket, $user): void {
            $ticket->forceFill([
                'status' => 'closed',
                'resolved_at' => now(),
            ])->save();

            SupportTicketMessage::query()->create([
                'support_ticket_id' => $ticket->id,
                'author_user_id' => $user->id,
                'author_name' => $user->name,
                'author_type' => 'system',
                'is_internal_note' => false,
                'body' => "{$user->name} closed this ticket.",
            ]);
        });

        return response()->json([
            'message' => 'Ticket closed.',
            'status' => 'closed',
        ]);
    }

    private function findAuthorizedTicket(User $user, int $ticketId): SupportTicket
    {
        $ticket = SupportTicket::query()->with('organization:id,name')->findOrFail($ticketId);

        if ($ticket->user_id === $user->id) {
            return $ticket;
        }

        if ($ticket->organization_id !== null) {
            $isOrgAdmin = OrganizationMembership::query()
                ->where('user_id', $user->id)
                ->where('organization_id', $ticket->organization_id)
                ->whereIn('role', [OrganizationRole::Owner->value, OrganizationRole::Admin->value])
                ->exists();

            if ($isOrgAdmin) {
                return $ticket;
            }
        }

        abort(404);
    }
}
