<?php

declare(strict_types=1);

namespace App\Support\Tenancy;

use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\OrganizationRole;
use App\Support\Enums\Permission;
use RuntimeException;

/**
 * Request-scoped holder for the authenticated user's active organization and role.
 * Registered as a scoped container binding so state resets cleanly between requests.
 */
final class TenantContext
{
    private ?Organization $organization = null;

    private ?OrganizationRole $role = null;

    public function set(Organization $organization, OrganizationRole $role): void
    {
        $this->organization = $organization;
        $this->role = $role;
    }

    public function clear(): void
    {
        $this->organization = null;
        $this->role = null;
    }

    public function hasOrganization(): bool
    {
        return $this->organization !== null;
    }

    public function organization(): Organization
    {
        if ($this->organization === null) {
            throw new RuntimeException('No active organization is bound to the current request context.');
        }

        return $this->organization;
    }

    public function organizationId(): int
    {
        return $this->organization()->id;
    }

    public function role(): OrganizationRole
    {
        if ($this->role === null) {
            throw new RuntimeException('No active organization role is bound to the current request context.');
        }

        return $this->role;
    }

    public function hasPermission(Permission $permission): bool
    {
        return $this->role?->hasPermission($permission) ?? false;
    }
}
