<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Support\Enums\OrganizationRole;
use App\Support\Enums\Permission;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\HasApiTokens;

/**
 * Immutable compliance & operational audit log.
 * Records cannot be mutated or deleted through Eloquent once persisted.
 *
 * @property bool $is_super_admin
 * @property Carbon|null $suspended_at
 * @property string|null $suspended_reason
 * @property Carbon|null $password_reset_required_at
 */
#[Fillable(['name', 'email', 'password', 'job_title', 'avatar_path', 'terms_accepted_at', 'is_super_admin', 'suspended_at', 'suspended_reason'])]
#[Hidden(['password', 'remember_token'])]

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'terms_accepted_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
            'is_super_admin' => 'boolean',
            'suspended_at' => 'datetime',
            'password_reset_required_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsToMany<Organization, $this, OrganizationMembership>
     */
    public function organizations(): BelongsToMany
    {
        return $this->belongsToMany(Organization::class, 'organization_user')
            ->using(OrganizationMembership::class)
            ->withPivot(['id', 'role', 'joined_at'])
            ->withTimestamps();
    }

    public function roleIn(Organization $organization): ?OrganizationRole
    {
        /** @var OrganizationMembership|null $membership */
        $membership = OrganizationMembership::query()
            ->where('organization_id', $organization->id)
            ->where('user_id', $this->id)
            ->first();

        return $membership?->role;
    }

    public function hasPermission(Organization $organization, Permission $permission): bool
    {
        return $this->roleIn($organization)?->hasPermission($permission) ?? false;
    }
}
