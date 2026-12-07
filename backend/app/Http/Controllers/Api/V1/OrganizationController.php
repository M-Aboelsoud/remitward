<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\Permission;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OrganizationController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function show(): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $role = $this->tenantContext->role();

        return response()->json([
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slug' => $organization->slug,
                'business_type' => $organization->business_type,
                'country' => $organization->country,
                'timezone' => $organization->timezone,
                'default_currency' => $organization->default_currency,
                'onboarding_step' => $organization->onboarding_step->value,
                'onboarding_completed_at' => $organization->onboarding_completed_at,
                'has_sample_data' => $organization->has_sample_data,
                'sender_name' => $organization->sender_name,
                'reply_to_email' => $organization->reply_to_email,
            ],
            'role' => $role->value,
            'permissions' => array_map(
                static fn (Permission $p): string => $p->value,
                $role->permissions()
            ),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'business_type' => ['sometimes', 'nullable', 'string', 'max:64'],
            'country' => ['sometimes', 'nullable', 'string', 'size:2', 'uppercase'],
            'timezone' => ['sometimes', 'string', 'timezone:all'],
            'default_currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'sender_name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'reply_to_email' => ['sometimes', 'nullable', 'email', 'max:255'],
        ]);

        $organization = $this->tenantContext->organization();
        $before = $organization->only(array_keys($validated));

        $organization->fill($validated)->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'organization.updated',
            entityType: 'organization',
            entityId: $organization->id,
            beforeData: $before,
            afterData: $organization->only(array_keys($validated)),
            userId: $user->id,
            request: $request,
        );

        return $this->show();
    }
}
