<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Models\Subscription;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\OnboardingStep;
use App\Support\Enums\OrganizationRole;
use App\Support\Enums\Permission;
use App\Support\Enums\SubscriptionStatus;
use App\Support\Mail\TransactionalMailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;

final class AuthController extends Controller
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
        private readonly TransactionalMailService $mailService,
    ) {}

    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'confirmed', Password::min(8)],
            'organization_name' => ['required', 'string', 'max:120'],
            'timezone' => ['sometimes', 'string', 'timezone:all'],
            'default_currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'accepted_terms' => ['sometimes', 'accepted'],
        ]);

        /** @var array{user: User, organization: Organization} $result */
        $result = DB::transaction(function () use ($validated, $request): array {
            $user = User::query()->create([
                'name' => trim($validated['name']),
                'email' => strtolower(trim($validated['email'])),
                'password' => $validated['password'],
                'last_login_at' => now(),
                'terms_accepted_at' => ($validated['accepted_terms'] ?? false) ? now() : null,
            ]);

            $organization = $this->provisionOrganizationForUser(
                user: $user,
                organizationName: trim($validated['organization_name']),
                timezone: $validated['timezone'] ?? 'UTC',
                defaultCurrency: $validated['default_currency'] ?? 'USD',
                request: $request,
            );

            return ['user' => $user, 'organization' => $organization];
        });

        $this->dispatchVerificationEmail($result['user']);

        $token = $result['user']->createToken('spa')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $this->serializeUser($result['user']),
            'organization' => [
                'id' => $result['organization']->id,
                'name' => $result['organization']->name,
                'slug' => $result['organization']->slug,
                'role' => OrganizationRole::Owner->value,
                'onboarding_step' => $result['organization']->onboarding_step->value,
                'permissions' => array_map(
                    static fn (Permission $p): string => $p->value,
                    OrganizationRole::Owner->permissions()
                ),
            ],
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::query()->where('email', strtolower(trim($validated['email'])))->first();

        if ($user->suspended_at !== null) {
            return response()->json([
                'message' => 'Your account has been suspended. Please contact support for assistance.',
            ], 403);
        }

        if ($user->password_reset_required_at !== null) {
            return response()->json([
                'code' => 'password_reset_required',
                'message' => 'For security reasons, you must reset your account password before signing in. Use the link emailed to you or request a fresh reset link.',
            ], 403);
        }

        if ($user === null || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Invalid credentials.',
            ], 401);
        }

        $user->forceFill(['last_login_at' => now()])->save();

        $token = $user->createToken('spa')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $this->serializeUser($user),
            'organizations' => $this->serializeMemberships($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {

        $user = $request->user();
        $impersonation = null;
        /** @var PersonalAccessToken|TransientToken|null $token */
        $token = $user->currentAccessToken();

        if (! $user instanceof User) {
            abort(401);
        }

        if (
            $token instanceof PersonalAccessToken
            && is_array($token->abilities)
            && in_array('support:read_only', $token->abilities, true)
        ) {
            $impersonatedOrgId = null;
            foreach ($token->abilities as $ability) {
                if (is_string($ability) && str_starts_with($ability, 'impersonate_org:')) {
                    $impersonatedOrgId = (int) substr($ability, strlen('impersonate_org:'));
                }
            }

            $impersonation = [
                'active' => true,
                'read_only' => true,
                'organization_id' => $impersonatedOrgId,
                'expires_at' => $token->expires_at?->toIso8601String(),
            ];
        }

        $memberships = $this->serializeMemberships($user);

        if ($impersonation !== null && $impersonation['organization_id'] !== null) {
            $pinnedOrgId = $impersonation['organization_id'];
            $filtered = [];

            foreach ($memberships as $membership) {
                if ((int) ($membership['id'] ?? 0) === $pinnedOrgId) {
                    $filtered[] = $membership;
                }
            }

            $memberships = $filtered;
        }

        return response()->json([
            'user' => $this->serializeUser($user),
            'organizations' => $memberships,
            'impersonation' => $impersonation,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user instanceof User) {
            /** @var PersonalAccessToken|TransientToken|null $token */
            $token = $user->currentAccessToken();

            if ($token instanceof PersonalAccessToken) {
                $token->delete();
            }
        }

        return response()->json(['message' => 'Logged out.']);
    }

    /**
     * Allows an authenticated user (including one removed from all workspaces)
     * to create a new organization and become its Owner.
     */
    public function createOrganization(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'min:2', 'max:120'],
            'timezone' => ['sometimes', 'string', 'timezone:all'],
            'default_currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
        ]);

        $organization = DB::transaction(fn (): Organization => $this->provisionOrganizationForUser(
            user: $user,
            organizationName: trim($validated['organization_name']),
            timezone: $validated['timezone'] ?? 'UTC',
            defaultCurrency: $validated['default_currency'] ?? 'USD',
            request: $request,
        ));

        return response()->json([
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slug' => $organization->slug,
                'role' => OrganizationRole::Owner->value,
                'onboarding_step' => $organization->onboarding_step->value,
                'permissions' => array_map(
                    static fn (Permission $p): string => $p->value,
                    OrganizationRole::Owner->permissions()
                ),
            ],
        ], 201);
    }

    public function leaveOrganization(Request $request, int $organizationId): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        /** @var OrganizationMembership|null $membership */
        $membership = OrganizationMembership::query()
            ->where('organization_id', $organizationId)
            ->where('user_id', $user->id)
            ->first();

        if ($membership === null) {
            return response()->json(['message' => 'Workspace membership not found.'], 404);
        }

        if ($membership->role === OrganizationRole::Owner) {
            $ownerCount = OrganizationMembership::query()
                ->where('organization_id', $organizationId)
                ->where('role', OrganizationRole::Owner->value)
                ->count();

            if ($ownerCount <= 1) {
                return response()->json([
                    'message' => 'You are the last remaining Owner of this workspace. Promote another Owner first or close the workspace in Settings.',
                ], 422);
            }
        }

        $leftRole = $membership->role->value;
        $membership->delete();

        $this->auditLogger->log(
            organizationId: $organizationId,
            action: 'team.member.left',
            entityType: 'user',
            entityId: $user->id,
            beforeData: ['role' => $leftRole],
            userId: $user->id,
            request: $request,
        );

        return response()->json(['message' => 'You have left the workspace.']);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
        ]);

        $email = strtolower(trim($validated['email']));
        $user = User::query()->where('email', $email)->first();

        if ($user !== null) {
            $plainToken = Str::random(64);

            DB::table('password_reset_tokens')->updateOrInsert(
                ['email' => $email],
                [
                    'token' => hash('sha256', $plainToken),
                    'created_at' => now(),
                ]
            );

            $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');
            $resetUrl = "{$frontendUrl}/reset-password?token={$plainToken}&email=".urlencode($email);

            $this->mailService->send(
                toEmail: $email,
                subject: 'Reset your RemitWard password',
                heading: 'Password reset requested',
                bodyText: "Hello {$user->name},\n\nWe received a request to reset the password for your RemitWard account. This secure link expires in 60 minutes.",
                ctaLabel: 'Reset Password',
                ctaUrl: $resetUrl,
            );
        }

        // Always return 200 to prevent account email enumeration
        return response()->json([
            'message' => 'If an account matches that email address, a password reset link has been sent.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'token' => ['required', 'string', 'min:32'],
            'password' => ['required', 'confirmed', Password::min(8)],
        ]);

        $email = strtolower(trim($validated['email']));

        $record = DB::table('password_reset_tokens')
            ->where('email', $email)
            ->first();

        if ($record === null || ! is_string($record->token ?? null)) {
            return response()->json(['message' => 'Password reset link is invalid or has expired.'], 422);
        }

        $createdAt = isset($record->created_at) ? Carbon::parse((string) $record->created_at) : null;

        if ($createdAt === null || $createdAt->copy()->addMinutes(60)->isPast()) {
            DB::table('password_reset_tokens')->where('email', $email)->delete();

            return response()->json(['message' => 'Password reset link has expired. Please request a new one.'], 422);
        }

        if (! hash_equals($record->token, hash('sha256', $validated['token']))) {
            return response()->json(['message' => 'Password reset link is invalid.'], 422);
        }

        $user = User::query()->where('email', $email)->first();

        if ($user === null) {
            return response()->json(['message' => 'Account not found.'], 422);
        }

        DB::transaction(static function () use ($user, $validated, $email): void {
            $user->forceFill([
                'password' => Hash::make($validated['password']),
                'password_reset_required_at' => null,
            ])->save();

            // Revoke prior API tokens after password reset
            $user->tokens()->delete();

            DB::table('password_reset_tokens')->where('email', $email)->delete();
        });

        return response()->json([
            'message' => 'Your password has been reset. You can now sign in with your new password.',
        ]);
    }

    public function resendVerification(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        if ($user->email_verified_at !== null) {
            return response()->json(['message' => 'Your email address is already verified.']);
        }

        $this->dispatchVerificationEmail($user);

        return response()->json([
            'message' => 'Verification link sent. Check your inbox to confirm your email address.',
        ]);
    }

    public function verifyEmail(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id' => ['required', 'integer'],
            'expires' => ['required', 'integer'],
            'signature' => ['required', 'string', 'size:64'],
        ]);

        if ((int) $validated['expires'] < time()) {
            return response()->json(['message' => 'Verification link has expired. Request a new link from your profile.'], 422);
        }

        $user = User::query()->find((int) $validated['id']);

        if ($user === null) {
            return response()->json(['message' => 'Invalid verification link.'], 422);
        }

        $expected = $this->signVerificationPayload($user, (int) $validated['expires']);

        if (! hash_equals($expected, $validated['signature'])) {
            return response()->json(['message' => 'Invalid verification signature.'], 422);
        }

        if ($user->email_verified_at === null) {
            $user->forceFill(['email_verified_at' => now()])->save();
        }

        return response()->json([
            'message' => 'Email address verified successfully.',
            'user' => $this->serializeUser($user->refresh()),
        ]);
    }

    private function provisionOrganizationForUser(
        User $user,
        string $organizationName,
        string $timezone,
        string $defaultCurrency,
        Request $request,
    ): Organization {
        $organization = Organization::query()->create([
            'name' => $organizationName,
            'slug' => $this->generateUniqueSlug($organizationName),
            'timezone' => $timezone,
            'default_currency' => $defaultCurrency,
            'onboarding_step' => OnboardingStep::CompanyProfile,
            'reply_to_email' => $user->email,
        ]);

        $organization->users()->attach($user->id, [
            'role' => OrganizationRole::Owner->value,
            'joined_at' => now(),
        ]);

        $starterPlan = Plan::query()->where('code', 'starter')->first();

        if ($starterPlan !== null) {
            Subscription::query()->create([
                'organization_id' => $organization->id,
                'plan_id' => $starterPlan->id,
                'status' => $starterPlan->monthly_price_cents === 0
                    ? SubscriptionStatus::Active
                    : SubscriptionStatus::Trialing,
                'billing_period' => 'monthly',
                'provider' => 'manual',
                'current_period_end' => $starterPlan->monthly_price_cents === 0
                    ? null
                    : now()->addDays(14),
            ]);
        }

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'organization.created',
            entityType: 'organization',
            entityId: $organization->id,
            afterData: ['name' => $organization->name, 'slug' => $organization->slug],
            userId: $user->id,
            request: $request,
        );

        return $organization;
    }

    private function dispatchVerificationEmail(User $user): void
    {
        $expires = time() + 86400; // 24 hours
        $signature = $this->signVerificationPayload($user, $expires);
        $frontendUrl = rtrim((string) config('remitward.frontend_url', 'http://localhost:5173'), '/');
        $verifyUrl = "{$frontendUrl}/verify-email?id={$user->id}&expires={$expires}&signature={$signature}";

        $this->mailService->send(
            toEmail: $user->email,
            subject: 'Verify your RemitWard email address',
            heading: 'Confirm your email address',
            bodyText: "Welcome to RemitWard, {$user->name}.\n\nPlease verify your email address to protect your workspace and enable live outbound collection reminders.",
            ctaLabel: 'Verify Email Address',
            ctaUrl: $verifyUrl,
        );
    }

    private function signVerificationPayload(User $user, int $expires): string
    {
        $appKey = (string) config('app.key');
        $payload = "{$user->id}|".strtolower($user->email)."|{$expires}";

        return hash_hmac('sha256', $payload, $appKey);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeUser(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'job_title' => $user->job_title,
            'avatar_url' => $user->avatar_path !== null
                ? asset('storage/'.ltrim($user->avatar_path, '/'))
                : null,
            'email_verified_at' => $user->email_verified_at !== null
                ? Carbon::parse($user->email_verified_at)->toIso8601String()
                : null,
            'terms_accepted_at' => $user->terms_accepted_at !== null
                ? Carbon::parse($user->terms_accepted_at)->toIso8601String()
                : null,
            'last_login_at' => $user->last_login_at !== null
                ? Carbon::parse($user->last_login_at)->toIso8601String()
                : null,
            'is_super_admin' => $user->is_super_admin,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function serializeMemberships(User $user): array
    {
        $memberships = OrganizationMembership::query()
            ->with('organization')
            ->where('user_id', $user->id)
            ->get();

        $items = [];

        foreach ($memberships as $membership) {
            $org = $membership->organization;

            if (! $org instanceof Organization) {
                continue;
            }

            $items[] = [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
                'role' => $membership->role->value,
                'onboarding_step' => $org->onboarding_step->value,
                'permissions' => array_map(
                    static fn (Permission $p): string => $p->value,
                    $membership->role->permissions()
                ),
            ];
        }

        return $items;
    }

    private function generateUniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $base = $base !== '' ? $base : 'workspace';
        $slug = $base;
        $counter = 1;

        while (Organization::withTrashed()->where('slug', $slug)->exists()) {
            $counter++;
            $slug = "{$base}-{$counter}";
        }

        return $slug;
    }
}
