<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Models\AuditLog;
use App\Http\Controllers\Controller;
use App\Support\Enums\AuditActorType;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AuditLogController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $search = trim((string) $request->query('search', ''));
        $entityType = trim((string) $request->query('entity_type', ''));
        $actorType = trim((string) $request->query('actor_type', ''));
        $dateFrom = $request->query('date_from');
        $dateTo = $request->query('date_to');
        $perPage = min(max((int) $request->query('per_page', '25'), 1), 100);

        $query = AuditLog::query()
            ->with('user:id,name,email')
            ->where('organization_id', $organization->id)
            ->orderByDesc('id');

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('action', 'like', "%{$search}%")
                    ->orWhere('entity_type', 'like', "%{$search}%")
                    ->orWhereHas('user', static function ($uq) use ($search): void {
                        $uq->where('name', 'like', "%{$search}%")
                            ->orWhere('email', 'like', "%{$search}%");
                    });
            });
        }

        if ($entityType !== '') {
            $query->where('entity_type', $entityType);
        }

        if ($actorType !== '' && AuditActorType::tryFrom($actorType) !== null) {
            $query->where('actor_type', $actorType);
        }

        if (is_string($dateFrom) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFrom) === 1) {
            $query->whereDate('created_at', '>=', $dateFrom);
        }

        if (is_string($dateTo) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateTo) === 1) {
            $query->whereDate('created_at', '<=', $dateTo);
        }

        $paginator = $query->paginate($perPage);

        $items = $paginator->getCollection()->map(static fn (AuditLog $log): array => [
            'id' => $log->id,
            'action' => $log->action,
            'actor_type' => $log->actor_type->value,
            'actor_name' => $log->user->name ?? ucfirst($log->actor_type->value),
            'actor_email' => $log->user->email ?? null,
            'entity_type' => $log->entity_type,
            'entity_id' => $log->entity_id,
            'before_data' => $log->before_data,
            'after_data' => $log->after_data,
            'ip_address' => $log->ip_address,
            'created_at' => $log->created_at->toIso8601String(),
        ])->values();

        $entityTypes = AuditLog::query()
            ->where('organization_id', $organization->id)
            ->distinct()
            ->orderBy('entity_type')
            ->pluck('entity_type')
            ->values()
            ->all();

        return response()->json([
            'data' => $items,
            'filters' => [
                'entity_types' => $entityTypes,
            ],
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }
}
