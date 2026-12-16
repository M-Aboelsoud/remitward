<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Support\Models\SupportTicket;
use App\Domains\Support\Models\SupportTicketMessage;
use App\Http\Controllers\Controller;
use App\Support\Mail\TransactionalMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class ContactController extends Controller
{
    public const ALLOWED_TOPICS = [
        'Product & Onboarding',
        'Growth / Scale Plan Inquiry',
        'CSV Migration Assistance',
        'Security & Compliance',
        'Custom Solution / Enterprise Override',
        'Other',
    ];

    public function __construct(
        private readonly TransactionalMailService $mailService,
    ) {}

    public function submit(Request $request): JsonResponse
    {
        // Honeypot check: bots fill hidden fields; return silent 200 without dispatching email
        if (trim((string) $request->input('website', '')) !== '') {
            return response()->json([
                'message' => 'Thank you. Your message has been received.',
            ]);
        }

        // Minimum human fill-time check (2 seconds) when client supplies render timestamp
        $loadedAt = $request->input('form_loaded_at');
        if (is_numeric($loadedAt) && ((time() - (int) $loadedAt) < 2)) {
            return response()->json([
                'message' => 'Thank you. Your message has been received.',
            ]);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'company' => ['nullable', 'string', 'max:160'],
            'topic' => ['required', 'string', Rule::in(self::ALLOWED_TOPICS)],
            'message' => ['required', 'string', 'min:10', 'max:4000'],
        ]);

        $supportEmail = (string) config('remitward.mail.support_email', 'hello@remitward.com');
        $companyLabel = isset($validated['company']) && trim($validated['company']) !== ''
            ? trim($validated['company'])
            : 'Not provided';

        $body = "Name: {$validated['name']}\n"
            ."Email: {$validated['email']}\n"
            ."Company: {$companyLabel}\n"
            ."Topic: {$validated['topic']}\n\n"
            ."Message:\n{$validated['message']}";

        $categoryMap = [
            'Product & Onboarding' => 'technical',
            'Growth / Scale Plan Inquiry' => 'billing',
            'CSV Migration Assistance' => 'technical',
            'Security & Compliance' => 'workspace',
            'Custom Solution / Enterprise Override' => 'custom_solution',
            'Other' => 'other',
        ];

        $ticket = SupportTicket::query()->create([
            'ticket_number' => SupportTicket::generateTicketNumber(),
            'requester_name' => trim($validated['name']),
            'requester_email' => strtolower(trim($validated['email'])),
            'source' => 'public_contact',
            'category' => $categoryMap[$validated['topic']] ?? 'other',
            'priority' => $validated['topic'] === 'Custom Solution / Enterprise Override' ? 'high' : 'normal',
            'status' => 'open',
            'subject' => "[Contact] {$validated['topic']} — {$companyLabel}",
        ]);

        SupportTicketMessage::query()->create([
            'support_ticket_id' => $ticket->id,
            'author_name' => trim($validated['name']),
            'author_type' => 'customer',
            'is_internal_note' => false,
            'body' => trim($validated['message']),
        ]);

        $this->mailService->send(
            toEmail: $supportEmail,
            subject: "[RemitWard Contact] {$validated['topic']} — {$validated['name']}",
            heading: "New inquiry: {$validated['topic']}",
            bodyText: $body,
            replyTo: strtolower(trim($validated['email'])),
        );

        return response()->json([
            'message' => 'Thank you. Our team has received your inquiry and will respond within one business day.',
        ], 201);
    }
}
