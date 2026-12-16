<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

final class EnforceSupportReadOnly
{
    /**
     * @param  Closure(Request): Response  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return $next($request);
        }
        /** @var PersonalAccessToken|TransientToken|null $token */
        $token = $user->currentAccessToken();
        $isReadOnlySupport = $token instanceof PersonalAccessToken
            && is_array($token->abilities)
            && in_array('support:read_only', $token->abilities, true);

        if (! $isReadOnlySupport && $user->suspended_at !== null) {
            return response()->json([
                'message' => 'Your account has been suspended. Please contact support for assistance.',
            ], 403);
        }

        if ($isReadOnlySupport) {
            $method = strtoupper($request->method());
            $isSafeRead = in_array($method, ['GET', 'HEAD', 'OPTIONS'], true);
            $isLogout = $request->is('api/v1/auth/logout');

            if (! $isSafeRead && ! $isLogout) {
                return response()->json([
                    'message' => 'Support inspection mode is read-only. Exit inspection mode to make administrative changes.',
                ], 403);
            }
        }

        return $next($request);
    }
}
