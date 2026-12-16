<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Domains\Admin\Services\PlatformAuditLogger;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Mail\TransactionalMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class AdminUserController extends Controller
{
    public function __construct(
        private readonly PlatformAuditLogger $platformAudit,
        private readonly TransactionalMailService $mailService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $filter = trim((string) $request->query('filter', ''));

        $query = User::query()->orderByDesc('id');

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('email', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%");
                if (ctype_digit($search)) {
                    $q->orWhere('id', (int) $search);
                }
            });
        }

        if ($filter === 'unverified') {
            $query->whereNull('email_verified_at');
        } elseif ($filter === 'suspended') {
            $query->whereNotNull('suspended_at');
        } elseif ($filter === 'admins') {
            $query->where('is_super_admin', true);
        }

        $users = $query->limit(50)->get();
        $userIds = $users->pluck('id')->all();

        $membershipsByUser = OrganizationMembership::query()
            ->with(['organization' => static fn ($q) => $q->withTrashed()->select(['id', 'name', 'deleted_at', 'suspended_at'])])
            ->whereIn('user_id', $userIds)
            ->get()
            ->groupBy('user_id');

        $items = $users->map(static function (User $u) use ($membershipsByUser): array {
            $orgs = ($membershipsByUser->get($u->id) ?? collect())
                ->map(static fn (OrganizationMembership $m): array => [
                    'organization_id' => $m->organization_id,
                    'organization_name' => $m->organization->name ?? "Org #{$m->organization_id}",
                    'role' => $m->role->value,
                    'is_deleted' => $m->organization?->deleted_at !== null,
                    'is_suspended' => $m->organization?->suspended_at !== null,
                ])
                ->values();

            return [
                'id' => $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'job_title' => $u->job_title,
                'is_super_admin' => $u->is_super_admin,
                'email_verified_at' => $u->email_verified_at !== null
                    ? Carbon::parse($u->email_verified_at)->toIso8601String()
                    : null,
                'last_login_at' => $u->last_login_at !== null
                    ? Carbon::parse($u->last_login_at)->toIso8601String()
                    : null,
                'suspended_at' => $u->suspended_at !== null
                    ? Carbon::parse($u->suspended_at)->toIso8601String()
                    : null,
                'suspended_reason' => $u->suspended_reason,
                'created_at' => $u->created_at !== null
                    ? Carbon::parse($u->created_at)->toIso8601String()
                    : null,
                'memberships' => $orgs,
            ];
        })->values();

        return response()->json(['users' => $items]);
    }

    public function forcePasswordReset(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $target = User::query()->findOrFail($userId);

        $plainToken = Str::random(64);
        $email = strtolower($target->email);

        DB::transaction(static function () use ($target, $email, $plainToken): void {
            $target->tokens()->delete();
            $target->forceFill(['password_reset_required_at' => now()])->save();

            DB::table('password_reset_tokens')->updateOrInsert(
                ['email' => $email],
                [
                    'token' => hash('sha256', $plainToken),
                    'created_at' => now(),
                ]
            );
        });

        $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');
        $resetUrl = "{$frontendUrl}/reset-password?token={$plainToken}&email=".urlencode($email);

        $this->mailService->send(
            toEmail: $email,
            subject: 'Action required: Reset your RemitWard password',
            heading: 'Support-initiated password reset',
            bodyText: "Hello {$target->name},\n\nRemitWard Support has reset your active sessions and generated a secure password reset link for your account. This link expires in 60 minutes.",
            ctaLabel: 'Set New Password',
            ctaUrl: $resetUrl,
        );

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.user.force_password_reset',
            targetType: 'user',
            targetId: $target->id,
            reason: trim($validated['reason']),
            metadata: ['email' => $email],
            request: $request,
        );

        return response()->json([
            'message' => "All active sessions revoked and forced password reset link sent to {$email}.",
            'reset_url' => config('remitward.mail.driver') === 'log' ? $resetUrl : null,
        ]);
    }

    public function verifyEmail(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $target = User::query()->findOrFail($userId);
        $target->forceFill(['email_verified_at' => now()])->save();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.user.verify_email',
            targetType: 'user',
            targetId: $target->id,
            reason: trim($validated['reason']),
            metadata: ['email' => $target->email],
            request: $request,
        );

        return response()->json([
            'message' => "{$target->email} marked as verified.",
        ]);
    }

    public function updateEmail(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $target = User::query()->findOrFail($userId);

        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($target->id)],
            'mark_verified' => ['sometimes', 'boolean'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $oldEmail = $target->email;
        $newEmail = strtolower(trim($validated['email']));

        $target->forceFill([
            'email' => $newEmail,
            'email_verified_at' => ($validated['mark_verified'] ?? true) ? now() : null,
        ])->save();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.user.email_updated',
            targetType: 'user',
            targetId: $target->id,
            reason: trim($validated['reason']),
            metadata: ['before' => $oldEmail, 'after' => $newEmail],
            request: $request,
        );

        return response()->json([
            'message' => "Account email updated from {$oldEmail} to {$newEmail}.",
            'email' => $newEmail,
        ]);
    }

    public function revokeSessions(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $target = User::query()->findOrFail($userId);
        $count = $target->tokens()->delete();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.user.sessions_revoked',
            targetType: 'user',
            targetId: $target->id,
            reason: trim($validated['reason']),
            metadata: ['revoked_tokens' => $count],
            request: $request,
        );

        return response()->json([
            'message' => "Revoked {$count} active session(s) for {$target->email}.",
        ]);
    }

    public function toggleSuspend(Request $request, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $target = User::query()->findOrFail($userId);

        if ($target->id === $admin->id) {
            return response()->json(['message' => 'You cannot suspend your own Super-Admin account.'], 422);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $isCurrentlySuspended = $target->suspended_at !== null;

        if ($isCurrentlySuspended) {
            $target->forceFill([
                'suspended_at' => null,
                'suspended_reason' => null,
            ])->save();

            $action = 'admin.user.unsuspended';
            $message = "Account {$target->email} has been unsuspended.";
        } else {
            $target->forceFill([
                'suspended_at' => now(),
                'suspended_reason' => trim($validated['reason']),
            ])->save();

            $target->tokens()->delete();

            $action = 'admin.user.suspended';
            $message = "Account {$target->email} suspended and signed out across all devices.";
        }

        $this->platformAudit->log(
            admin: $admin,
            action: $action,
            targetType: 'user',
            targetId: $target->id,
            reason: trim($validated['reason']),
            metadata: ['email' => $target->email],
            request: $request,
        );

        return response()->json([
            'message' => $message,
            'suspended' => ! $isCurrentlySuspended,
        ]);
    }
}
