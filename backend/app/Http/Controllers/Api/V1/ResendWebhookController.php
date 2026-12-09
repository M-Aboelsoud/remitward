<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\EmailMessage;
use App\Http\Controllers\Controller;
use App\Support\Enums\AuditActorType;
use App\Support\Enums\EmailDeliveryStatus;
use App\Support\Tenancy\OrganizationScope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Receives signed Resend/Svix delivery, bounce, and complaint webhooks.
 */
final class ResendWebhookController extends Controller
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    public function handle(Request $request): JsonResponse
    {
        $secret = config('remitward.mail.resend_webhook_secret');

        if (is_string($secret) && trim($secret) !== '' && ! $this->verifySvixSignature($request, $secret)) {
            return response()->json(['message' => 'Invalid webhook signature.'], 401);
        }

        $payload = $request->json()->all();
        $eventType = is_string($payload['type'] ?? null) ? $payload['type'] : '';
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $emailId = is_string($data['email_id'] ?? null) ? $data['email_id'] : null;

        if ($emailId === null) {
            return response()->json(['status' => 'ignored']);
        }

        /** @var EmailMessage|null $message */
        $message = EmailMessage::withoutGlobalScope(OrganizationScope::class)
            ->where('provider_message_id', $emailId)
            ->first();

        if ($message === null) {
            return response()->json(['status' => 'not_matched']);
        }

        $nextStatus = match ($eventType) {
            'email.delivered' => EmailDeliveryStatus::Delivered,
            'email.bounced' => EmailDeliveryStatus::Bounced,
            'email.complained' => EmailDeliveryStatus::Complained,
            default => null,
        };

        if ($nextStatus === null) {
            return response()->json(['status' => 'ignored']);
        }

        $previousStatus = $message->status->value;
        $message->status = $nextStatus;

        if ($nextStatus === EmailDeliveryStatus::Delivered) {
            $message->delivered_at = now();
        } else {
            $message->bounced_at = now();
        }

        $message->metadata_json = array_merge($message->metadata_json ?? [], [
            'last_webhook_event' => $eventType,
            'last_webhook_at' => now()->toIso8601String(),
        ]);
        $message->save();

        $this->auditLogger->log(
            organizationId: $message->organization_id,
            action: "email.{$nextStatus->value}",
            entityType: 'email_message',
            entityId: $message->id,
            beforeData: ['status' => $previousStatus],
            afterData: ['status' => $nextStatus->value, 'provider_message_id' => $emailId],
            actorType: AuditActorType::System,
        );

        return response()->json(['status' => 'processed']);
    }

    private function verifySvixSignature(Request $request, string $secret): bool
    {
        $svixId = $request->header('svix-id');
        $svixTimestamp = $request->header('svix-timestamp');
        $svixSignature = $request->header('svix-signature');

        if (! is_string($svixId) || ! is_string($svixTimestamp) || ! is_string($svixSignature)) {
            return false;
        }

        if (! ctype_digit($svixTimestamp) || abs(time() - (int) $svixTimestamp) > 300) {
            return false;
        }

        $keyMaterial = str_starts_with($secret, 'whsec_')
            ? base64_decode(substr($secret, 6), true)
            : $secret;

        if (! is_string($keyMaterial) || $keyMaterial === '') {
            return false;
        }

        $signedContent = "{$svixId}.{$svixTimestamp}.".$request->getContent();
        $expected = base64_encode(hash_hmac('sha256', $signedContent, $keyMaterial, true));

        foreach (explode(' ', trim($svixSignature)) as $part) {
            $segments = explode(',', $part, 2);

            if (count($segments) === 2 && $segments[0] === 'v1' && hash_equals($expected, $segments[1])) {
                return true;
            }
        }

        return false;
    }
}
