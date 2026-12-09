<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

use App\Domains\Collections\Models\CollectionRule;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\CollectionTone;
use Illuminate\Database\Eloquent\Collection;

final class CollectionRuleService
{
    /**
     * Ensure every organization has the 5 default B2B cadence rules if none exist yet.
     *
     * @return Collection<int, CollectionRule>
     */
    public function ensureDefaults(Organization $organization): Collection
    {
        $existing = CollectionRule::query()
            ->where('organization_id', $organization->id)
            ->orderBy('trigger_days_offset')
            ->get();

        if ($existing->isNotEmpty()) {
            return $existing;
        }

        $defaults = [
            ['name' => 'Pre-due courtesy reminder', 'offset' => -7, 'tone' => CollectionTone::Friendly, 'order' => 1],
            ['name' => 'Payment due notice', 'offset' => 0, 'tone' => CollectionTone::Professional, 'order' => 2],
            ['name' => 'First overdue follow-up', 'offset' => 3, 'tone' => CollectionTone::Professional, 'order' => 3],
            ['name' => 'Second overdue follow-up', 'offset' => 7, 'tone' => CollectionTone::Firm, 'order' => 4],
            ['name' => 'Escalation review flag', 'offset' => 14, 'tone' => CollectionTone::Escalation, 'order' => 5],
        ];

        foreach ($defaults as $step) {
            CollectionRule::query()->create([
                'organization_id' => $organization->id,
                'name' => $step['name'],
                'trigger_days_offset' => $step['offset'],
                'tone' => $step['tone'],
                'channel' => 'email',
                'requires_approval' => true,
                'is_active' => true,
                'sort_order' => $step['order'],
            ]);
        }

        return CollectionRule::query()
            ->where('organization_id', $organization->id)
            ->orderBy('trigger_days_offset')
            ->get();
    }
}
