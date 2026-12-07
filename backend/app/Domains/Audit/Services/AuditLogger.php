<?php

declare(strict_types=1);

namespace App\Domains\Audit\Services;

use App\Domains\Audit\Models\AuditLog;
use App\Support\Enums\AuditActorType;
use Illuminate\Http\Request;

final class AuditLogger
{
    /**
     * Record an immutable compliance entry for human, system, or AI operations.
     *
     * @param  array<string, mixed>|null  $beforeData
     * @param  array<string, mixed>|null  $afterData
     */
    public function log(
        int $organizationId,
        string $action,
        string $entityType,
        ?int $entityId = null,
        ?array $beforeData = null,
        ?array $afterData = null,
        AuditActorType $actorType = AuditActorType::User,
        ?int $userId = null,
        ?Request $request = null,
    ): AuditLog {
        return AuditLog::query()->create([
            'organization_id' => $organizationId,
            'actor_type' => $actorType,
            'user_id' => $userId,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'before_data' => $beforeData,
            'after_data' => $afterData,
            'ip_address' => $request?->ip(),
            'user_agent' => $request?->userAgent(),
        ]);
    }
}
