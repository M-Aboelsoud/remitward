<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Support\Enums\Permission;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class RequirePermission
{
    public function __construct(
        private readonly TenantContext $tenantContext,
    ) {}

    public function handle(Request $request, Closure $next, string $permissionValue): Response
    {
        $permission = Permission::from($permissionValue);

        if (! $this->tenantContext->hasPermission($permission)) {
            return response()->json([
                'message' => 'You do not have permission to perform this action.',
            ], 403);
        }

        return $next($request);
    }
}
