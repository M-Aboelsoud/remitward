<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationInvitation;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\OrganizationRole;
use App\Support\Tenancy\OrganizationScope;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Throwable;

final class TeamController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly EntitlementService $entitlements,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function index(): JsonResponse
    {
        $organization = $this->tenantContext->organization();

        $members = OrganizationMembership::query()
            ->with('user:id,name,email,last_login_at')
            ->where('organization_id', $organization->id)
            ->orderBy('joined_at')
            ->get()
            ->map(static fn (OrganizationMembership $m): array => [
                'user_id' => $m->user_id,
                'name' => $m->user?->name,
                'email' => $m->user?->email,
                'role' => $m->role->value,
                'joined_at' => $m->joined_at,
                'last_login_at' => $m->user?->last_login_at,
            ]);

        $invitations = OrganizationInvitation::query()
            ->whereNull('accepted_at')
            ->where('expires_at', '>', now())
            ->orderByDesc('created_at')
            ->get()
            ->map(static fn (OrganizationInvitation $inv): array => [
                'id' => $inv->id,
                'email' => $inv->email,
                'role' => $inv->role->value,
                'expires_at' => $inv->expires_at,
            ]);

        return response()->json([
            'members' => $members,
            'invitations' => $invitations,
        ]);
    }

    public function invite(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'role' => ['required', Rule::enum(OrganizationRole::class)],
        ]);

        $targetRole = OrganizationRole::from($validated['role']);
        $actorRole = $this->tenantContext->role();
        $organization = $this->tenantContext->organization();

        if ($targetRole === OrganizationRole::Owner && $actorRole !== OrganizationRole::Owner) {
            return response()->json([
                'message' => 'Only an Owner can invite another Owner.',
            ], 403);
        }

        $email = strtolower($validated['email']);

        $alreadyMember = OrganizationMembership::query()
            ->where('organization_id', $organization->id)
            ->whereHas('user', static fn ($q) => $q->where('email', $email))
            ->exists();

        if ($alreadyMember) {
            return response()->json([
                'message' => 'This user is already a member of the organization.',
            ], 422);
        }

        $maxSeats = (int) $this->entitlements->get($organization, 'max_team_seats', 2);
        $currentSeats = OrganizationMembership::query()->where('organization_id', $organization->id)->count()
            + OrganizationInvitation::query()->whereNull('accepted_at')->where('expires_at', '>', now())->count();

        if ($currentSeats >= $maxSeats) {
            return response()->json([
                'message' => "Team seat limit ({$maxSeats}) reached for your current plan.",
            ], 422);
        }

        $plainToken = Str::random(48);

        $invitation = OrganizationInvitation::query()->create([
            'email' => $email,
            'role' => $targetRole,
            'token_hash' => hash('sha256', $plainToken),
            'invited_by_user_id' => $actor->id,
            'expires_at' => now()->addDays(7),
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'team.invitation.created',
            entityType: 'organization_invitation',
            entityId: $invitation->id,
            afterData: ['email' => $email, 'role' => $targetRole->value],
            userId: $actor->id,
            request: $request,
        );

        $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');
        $inviteUrl = "{$frontendUrl}/accept-invite?token={$plainToken}";

        if (config('remitward.mail.driver') === 'resend') {
            $apiKey = config('remitward.mail.resend_api_key');

            if (is_string($apiKey) && trim($apiKey) !== '') {
                $fromEmail = (string) config('remitward.mail.default_from_email', 'billing@remitward.com');
                $fromName = (string) config('remitward.mail.default_from_name', 'RemitWard');

                try {
                    Http::timeout(10)
                        ->withToken($apiKey)
                        ->post('https://api.resend.com/emails', [
                            'from' => "{$fromName} <{$fromEmail}>",
                            'to' => [$email],
                            'subject' => "You're invited to join {$organization->name} on RemitWard",
                            'text' => "Hello,\n\n{$actor->name} invited you to join {$organization->name} on RemitWard as {$targetRole->value}.\n\nAccept your invitation here:\n{$inviteUrl}\n\nThis invitation expires in 7 days.",
                        ]);
                } catch (Throwable) {
                    // Non-blocking: invite URL is also returned directly to the workspace UI
                }
            }
        }

        return response()->json([
            'invitation' => [
                'id' => $invitation->id,
                'email' => $invitation->email,
                'role' => $invitation->role->value,
                'expires_at' => $invitation->expires_at,
                'invite_token' => $plainToken,
                'invite_url' => $inviteUrl,
            ],
        ], 201);
    }

    public function previewInvitation(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'min:16'],
        ]);

        /** @var OrganizationInvitation|null $invitation */
        $invitation = OrganizationInvitation::withoutGlobalScope(OrganizationScope::class)
            ->with('organization')
            ->where('token_hash', hash('sha256', $validated['token']))
            ->first();

        if ($invitation === null || ! $invitation->isPending() || ! $invitation->organization instanceof Organization) {
            return response()->json([
                'message' => 'This invitation link is invalid or has expired.',
            ], 404);
        }

        $email = strtolower($invitation->email);
        $userExists = User::query()->where('email', $email)->exists();

        return response()->json([
            'invitation' => [
                'email' => $email,
                'role' => $invitation->role->value,
                'expires_at' => $invitation->expires_at->toIso8601String(),
                'user_exists' => $userExists,
                'organization' => [
                    'id' => $invitation->organization->id,
                    'name' => $invitation->organization->name,
                    'slug' => $invitation->organization->slug,
                ],
            ],
        ]);
    }

    public function acceptInvitationNewUser(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string', 'min:16'],
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'password' => ['required', 'string', Password::min(8), 'confirmed'],
        ]);

        /** @var OrganizationInvitation|null $invitation */
        $invitation = OrganizationInvitation::withoutGlobalScope(OrganizationScope::class)
            ->with('organization')
            ->where('token_hash', hash('sha256', $validated['token']))
            ->first();

        if ($invitation === null || ! $invitation->isPending() || ! $invitation->organization instanceof Organization) {
            return response()->json([
                'message' => 'This invitation link is invalid or has expired.',
            ], 404);
        }

        $email = strtolower($invitation->email);

        if (User::query()->where('email', $email)->exists()) {
            return response()->json([
                'message' => 'An account already exists for this email. Please sign in to accept the invitation.',
            ], 422);
        }

        $organization = $invitation->organization;

        /** @var array{user: User, token: string} $created */
        $created = DB::transaction(function () use ($organization, $invitation, $email, $validated, $request): array {
            $user = User::query()->create([
                'name' => trim($validated['name']),
                'email' => $email,
                'password' => Hash::make($validated['password']),
            ]);

            $user->forceFill(['email_verified_at' => now()])->save();

            $organization->users()->attach($user->id, [
                'role' => $invitation->role->value,
                'joined_at' => now(),
            ]);

            $invitation->forceFill(['accepted_at' => now()])->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'team.invitation.accepted',
                entityType: 'organization_invitation',
                entityId: $invitation->id,
                afterData: [
                    'user_id' => $user->id,
                    'role' => $invitation->role->value,
                    'new_account' => true,
                ],
                userId: $user->id,
                request: $request,
            );

            $plainToken = $user->createToken('auth_token')->plainTextToken;

            return ['user' => $user, 'token' => $plainToken];
        });

        return response()->json([
            'token' => $created['token'],
            'user' => [
                'id' => $created['user']->id,
                'name' => $created['user']->name,
                'email' => $created['user']->email,
            ],
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slug' => $organization->slug,
                'role' => $invitation->role->value,
            ],
        ], 201);
    }

    public function acceptInvitation(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'token' => ['required', 'string', 'min:16'],
        ]);

        /** @var OrganizationInvitation|null $invitation */
        $invitation = OrganizationInvitation::withoutGlobalScope(OrganizationScope::class)
            ->with('organization')
            ->where('token_hash', hash('sha256', $validated['token']))
            ->first();

        if ($invitation === null || ! $invitation->isPending() || ! $invitation->organization instanceof Organization) {
            return response()->json([
                'message' => 'Invitation is invalid or has expired.',
            ], 404);
        }

        if (strtolower($user->email) !== strtolower($invitation->email)) {
            return response()->json([
                'message' => 'This invitation belongs to a different email address.',
            ], 403);
        }

        $organization = $invitation->organization;

        DB::transaction(function () use ($organization, $user, $invitation, $request): void {
            $organization->users()->syncWithoutDetaching([
                $user->id => [
                    'role' => $invitation->role->value,
                    'joined_at' => now(),
                ],
            ]);

            $invitation->forceFill(['accepted_at' => now()])->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'team.invitation.accepted',
                entityType: 'organization_invitation',
                entityId: $invitation->id,
                afterData: ['user_id' => $user->id, 'role' => $invitation->role->value],
                userId: $user->id,
                request: $request,
            );
        });

        return response()->json([
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slug' => $organization->slug,
                'role' => $invitation->role->value,
            ],
        ]);
    }

    public function updateRole(Request $request, int $userId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'role' => ['required', Rule::enum(OrganizationRole::class)],
        ]);

        $organization = $this->tenantContext->organization();
        $actorRole = $this->tenantContext->role();
        $newRole = OrganizationRole::from($validated['role']);

        /** @var OrganizationMembership|null $membership */
        $membership = OrganizationMembership::query()
            ->where('organization_id', $organization->id)
            ->where('user_id', $userId)
            ->first();

        if ($membership === null) {
            return response()->json(['message' => 'Member not found.'], 404);
        }

        if (($membership->role === OrganizationRole::Owner || $newRole === OrganizationRole::Owner)
            && $actorRole !== OrganizationRole::Owner
        ) {
            return response()->json([
                'message' => 'Only an Owner can assign or modify the Owner role.',
            ], 403);
        }

        if ($membership->role === OrganizationRole::Owner && $newRole !== OrganizationRole::Owner) {
            $ownerCount = OrganizationMembership::query()
                ->where('organization_id', $organization->id)
                ->where('role', OrganizationRole::Owner->value)
                ->count();

            if ($ownerCount <= 1) {
                return response()->json([
                    'message' => 'Cannot demote the last remaining Owner of the organization.',
                ], 422);
            }
        }

        $previousRole = $membership->role->value;
        $membership->role = $newRole;
        $membership->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'team.member.role_updated',
            entityType: 'user',
            entityId: $userId,
            beforeData: ['role' => $previousRole],
            afterData: ['role' => $newRole->value],
            userId: $actor->id,
            request: $request,
        );

        return response()->json([
            'user_id' => $membership->user_id,
            'role' => $membership->role->value,
        ]);
    }

    public function removeMember(Request $request, int $userId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $actorRole = $this->tenantContext->role();

        /** @var OrganizationMembership|null $membership */
        $membership = OrganizationMembership::query()
            ->where('organization_id', $organization->id)
            ->where('user_id', $userId)
            ->first();

        if ($membership === null) {
            return response()->json(['message' => 'Member not found.'], 404);
        }

        if ($membership->role === OrganizationRole::Owner && $actorRole !== OrganizationRole::Owner) {
            return response()->json([
                'message' => 'Only an Owner can remove another Owner.',
            ], 403);
        }

        if ($membership->role === OrganizationRole::Owner) {
            $ownerCount = OrganizationMembership::query()
                ->where('organization_id', $organization->id)
                ->where('role', OrganizationRole::Owner->value)
                ->count();

            if ($ownerCount <= 1) {
                return response()->json([
                    'message' => 'Cannot remove the last remaining Owner of the organization.',
                ], 422);
            }
        }

        $removedRole = $membership->role->value;
        $membership->delete();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'team.member.removed',
            entityType: 'user',
            entityId: $userId,
            beforeData: ['role' => $removedRole],
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['message' => 'Member removed.']);
    }
}
