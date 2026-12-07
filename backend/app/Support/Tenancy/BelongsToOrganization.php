<?php

declare(strict_types=1);

namespace App\Support\Tenancy;

use Illuminate\Database\Eloquent\Model;

/**
 * Apply to every tenant-owned model to enforce global query isolation
 * and automatic organization_id assignment on creation.
 *
 * @mixin Model
 */
trait BelongsToOrganization
{
    protected static function bootBelongsToOrganization(): void
    {
        static::addGlobalScope(new OrganizationScope);

        static::creating(static function (Model $model): void {
            if ($model->getAttribute('organization_id') !== null) {
                return;
            }

            $context = app(TenantContext::class);

            if ($context->hasOrganization()) {
                $model->setAttribute('organization_id', $context->organizationId());
            }
        });
    }
}
