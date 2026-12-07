<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Models\User;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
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

        $this->tenantContext->set($membership->organization, $membership->role);

        return $next($request);
    }
}
