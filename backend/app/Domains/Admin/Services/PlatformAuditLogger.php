<?php

declare(strict_types=1);

namespace App\Domains\Admin\Services;

use App\Domains\Admin\Models\PlatformAuditLog;
use App\Models\User;
use Illuminate\Http\Request;

final class PlatformAuditLogger
{
    /**
     * @param  array<string, mixed>|null  $metadata
     */
    public function log(
        User $admin,
        string $action,
        string $targetType,
        ?int $targetId = null,
        ?string $reason = null,
        ?array $metadata = null,
        ?Request $request = null,
    ): PlatformAuditLog {
        return PlatformAuditLog::query()->create([
            'admin_user_id' => $admin->id,
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'reason' => $reason,
            'metadata_json' => $metadata,
            'ip_address' => $request?->ip(),
        ]);
    }
}
