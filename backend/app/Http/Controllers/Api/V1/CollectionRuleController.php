<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionRule;
use App\Domains\Collections\Services\CollectionRuleService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\CollectionTone;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class CollectionRuleController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly CollectionRuleService $ruleService,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function index(): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $rules = $this->ruleService->ensureDefaults($organization);

        return response()->json([
            'data' => $rules->map(fn (CollectionRule $rule): array => $this->serialize($rule))->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'trigger_days_offset' => [
                'required',
                'integer',
                'min:-60',
                'max:365',
                Rule::unique('collection_rules', 'trigger_days_offset')
                    ->where('organization_id', $organization->id)
                    ->where('channel', 'email'),
            ],
            'tone' => ['required', Rule::enum(CollectionTone::class)],
            'requires_approval' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $rule = CollectionRule::query()->create([
            'name' => $validated['name'],
            'trigger_days_offset' => (int) $validated['trigger_days_offset'],
            'tone' => CollectionTone::from($validated['tone']),
            'channel' => 'email',
            'requires_approval' => (bool) ($validated['requires_approval'] ?? true),
            'is_active' => (bool) ($validated['is_active'] ?? true),
            'sort_order' => (int) CollectionRule::query()->max('sort_order') + 1,
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_rule.created',
            entityType: 'collection_rule',
            entityId: $rule->id,
            afterData: $this->serialize($rule),
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['rule' => $this->serialize($rule)], 201);
    }

    public function update(Request $request, int $ruleId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $rule = CollectionRule::query()->findOrFail($ruleId);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'trigger_days_offset' => [
                'sometimes',
                'integer',
                'min:-60',
                'max:365',
                Rule::unique('collection_rules', 'trigger_days_offset')
                    ->where('organization_id', $organization->id)
                    ->where('channel', $rule->channel)
                    ->ignore($rule->id),
            ],
            'tone' => ['sometimes', Rule::enum(CollectionTone::class)],
            'requires_approval' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $before = $this->serialize($rule);
        $rule->fill($validated)->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_rule.updated',
            entityType: 'collection_rule',
            entityId: $rule->id,
            beforeData: $before,
            afterData: $this->serialize($rule),
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['rule' => $this->serialize($rule)]);
    }

    public function destroy(Request $request, int $ruleId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $rule = CollectionRule::query()->findOrFail($ruleId);
        $snapshot = $this->serialize($rule);

        $rule->delete();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'collection_rule.deleted',
            entityType: 'collection_rule',
            entityId: $ruleId,
            beforeData: $snapshot,
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['message' => 'Collection rule deleted.']);
    }

    /**
     * @return array<string, mixed>
     */
    private function serialize(CollectionRule $rule): array
    {
        return [
            'id' => $rule->id,
            'name' => $rule->name,
            'trigger_days_offset' => $rule->trigger_days_offset,
            'tone' => $rule->tone->value,
            'channel' => $rule->channel,
            'requires_approval' => $rule->requires_approval,
            'is_active' => $rule->is_active,
            'sort_order' => $rule->sort_order,
        ];
    }
}
