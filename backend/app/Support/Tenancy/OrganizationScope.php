<?php

declare(strict_types=1);

namespace App\Support\Tenancy;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

/**
 * Automatically restricts Eloquent queries to the active tenant when a TenantContext is bound.
 */
final class OrganizationScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $context = app(TenantContext::class);

        if ($context->hasOrganization()) {
            $builder->where(
                $model->qualifyColumn('organization_id'),
                $context->organizationId()
            );
        }
    }
}
