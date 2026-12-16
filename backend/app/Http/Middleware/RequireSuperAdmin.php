<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

final class RequireSuperAdmin
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->is_super_admin || $user->suspended_at !== null) {
            return response()->json(['message' => 'Platform administrator access required.'], 403);
        }

        // Disallow calling admin endpoints while using a read-only support impersonation token
        /** @var PersonalAccessToken|TransientToken|null $token */
        $token = $user->currentAccessToken();
        if (
            $token instanceof PersonalAccessToken
            && is_array($token->abilities)
            && in_array('support:read_only', $token->abilities, true)
        ) {
            return response()->json(['message' => 'Exit support inspection mode before accessing admin routes.'], 403);
        }

        return $next($request);
    }
}
