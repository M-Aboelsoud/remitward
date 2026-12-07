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
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
        ]);

        /** @var array{user: User, organization: Organization} $result */
        $result = DB::transaction(function () use ($validated, $request): array {
            $user = User::query()->create([
                'name' => $validated['name'],
                'email' => strtolower($validated['email']),
                'password' => $validated['password'],
                'last_login_at' => now(),
            ]);

            $organization = Organization::query()->create([
                'name' => $validated['organization_name'],
                'slug' => $this->generateUniqueSlug($validated['organization_name']),
                'timezone' => $validated['timezone'] ?? 'UTC',
                'default_currency' => $validated['default_currency'] ?? 'USD',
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
                    'status' => SubscriptionStatus::Trialing,
                    'billing_period' => 'monthly',
                    'provider' => 'manual',
                    'current_period_end' => now()->addDays(14),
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

            return ['user' => $user, 'organization' => $organization];
        });

        $token = $result['user']->createToken('spa')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => $result['user']->id,
                'name' => $result['user']->name,
                'email' => $result['user']->email,
            ],
            'organization' => [
                'id' => $result['organization']->id,
                'name' => $result['organization']->name,
                'slug' => $result['organization']->slug,
                'role' => OrganizationRole::Owner->value,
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

        $user = User::query()->where('email', strtolower($validated['email']))->first();

        if ($user === null || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Invalid credentials.',
            ], 401);
        }

        $user->forceFill(['last_login_at' => now()])->save();

        $token = $user->createToken('spa')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
            ],
            'organizations' => $this->serializeMemberships($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'last_login_at' => $user->last_login_at,
            ],
            'organizations' => $this->serializeMemberships($user),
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

        while (Organization::query()->where('slug', $slug)->exists()) {
            $counter++;
            $slug = "{$base}-{$counter}";
        }

        return $slug;
    }
}
