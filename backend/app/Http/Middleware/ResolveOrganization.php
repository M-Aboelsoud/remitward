<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the active tenant from the X-Organization-Id header and verifies membership.
 * Returns 404 (not 403) when membership is absent to prevent cross-tenant ID enumeration.
 */
final class ResolveOrganization
{
    public function __construct(
        private readonly TenantContext $tenantContext,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401, 'Unauthenticated.');
        }

        $headerValue = $request->header('X-Organization-Id');

        if (! is_string($headerValue) || ! ctype_digit($headerValue)) {
            return response()->json([
                'message' => 'A valid X-Organization-Id header is required.',
            ], 400);
        }

        $organizationId = (int) $headerValue;

        /** @var OrganizationMembership|null $membership */
        $membership = OrganizationMembership::query()
            ->with('organization')
            ->where('organization_id', $organizationId)
            ->where('user_id', $user->id)
            ->first();

        if ($membership === null || ! $membership->organization instanceof Organization) {
            return response()->json([
                'message' => 'Organization not found.',
            ], 404);
        }

        $organization = $membership->organization;
        $this->tenantContext->set($organization, $membership->role);
        /** @var PersonalAccessToken|TransientToken|null $token */
        $token = $user->currentAccessToken();

        $isReadOnlySupport = $token instanceof PersonalAccessToken
            && is_array($token->abilities)
            && in_array('support:read_only', $token->abilities, true);

        if ($organization->suspended_at !== null && ! $isReadOnlySupport) {
            return response()->json([
                'message' => 'This workspace has been suspended by platform administration. Please contact support.',
            ], 403);
        }

        if ($isReadOnlySupport && ! in_array("impersonate_org:{$organization->id}", $token->abilities, true)) {
            return response()->json([
                'message' => 'This support inspection session is strictly scoped to a single workspace.',
            ], 403);
        }

        return $next($request);
    }
}
