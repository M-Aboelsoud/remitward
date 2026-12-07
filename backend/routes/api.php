<?php

declare(strict_types=1);

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BillingController;
use App\Http\Controllers\Api\V1\OnboardingController;
use App\Http\Controllers\Api\V1\OrganizationController;
use App\Http\Controllers\Api\V1\TeamController;
use App\Support\Enums\Permission;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Public auth & pricing endpoints
    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/billing/plans', [BillingController::class, 'plans']);

    // Authenticated (user-level, no active org required)
    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/invitations/accept', [TeamController::class, 'acceptInvitation']);
    });

    // Tenant-scoped authenticated routes (requires X-Organization-Id)
    Route::middleware(['auth:sanctum', 'tenant'])->group(function (): void {
        Route::get('/organization', [OrganizationController::class, 'show'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::patch('/organization', [OrganizationController::class, 'update'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        Route::get('/billing/entitlements', [BillingController::class, 'entitlements'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::get('/onboarding/state', [OnboardingController::class, 'state'])
            ->middleware('permission:'.Permission::DashboardView->value);

        Route::patch('/onboarding/step', [OnboardingController::class, 'updateStep'])
            ->middleware('permission:'.Permission::OrgSettingsWrite->value);

        Route::get('/team', [TeamController::class, 'index'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::post('/team/invitations', [TeamController::class, 'invite'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::patch('/team/members/{userId}/role', [TeamController::class, 'updateRole'])
            ->middleware('permission:'.Permission::TeamManage->value);

        Route::delete('/team/members/{userId}', [TeamController::class, 'removeMember'])
            ->middleware('permission:'.Permission::TeamManage->value);
    });
});
