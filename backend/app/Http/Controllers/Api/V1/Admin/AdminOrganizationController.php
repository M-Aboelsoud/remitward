<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Domains\Admin\Services\PlatformAuditLogger;
use App\Domains\Audit\Models\AuditLog;
use App\Domains\Billing\Models\OrganizationEntitlementOverride;
use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Billing\Services\MerchantOfRecordService;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationInvitation;
use App\Domains\Organizations\Models\OrganizationMembership;
use App\Domains\Support\Models\SupportTicket;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\OrganizationRole;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

final class AdminOrganizationController extends Controller
{
    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly MerchantOfRecordService $morService,
        private readonly PlatformAuditLogger $platformAudit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $status = trim((string) $request->query('status', 'all'));

        $query = Organization::withTrashed()
            ->with(['activeSubscription.plan'])
            ->orderByDesc('id');

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('slug', 'like', "%{$search}%")
                    ->orWhere('reply_to_email', 'like', "%{$search}%");
                if (ctype_digit($search)) {
                    $q->orWhere('id', (int) $search);
                }
            });
        }

        if ($status === 'active') {
            $query->whereNull('deleted_at')->whereNull('suspended_at');
        } elseif ($status === 'suspended') {
            $query->whereNull('deleted_at')->whereNotNull('suspended_at');
        } elseif ($status === 'deleted') {
            $query->onlyTrashed();
        }

        $orgs = $query->limit(50)->get();

        $items = [];

        foreach ($orgs as $org) {
            $sub = $org->activeSubscription;
            $memberCount = OrganizationMembership::query()->where('organization_id', $org->id)->count();
            $activeInvoices = Invoice::withoutGlobalScopes()
                ->where('organization_id', $org->id)
                ->where('is_sample', false)
                ->whereIn('status', InvoiceStatus::activeQuotaValues())
                ->count();

            $items[] = [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
                'default_currency' => $org->default_currency,
                'reply_to_email' => $org->reply_to_email,
                'plan_code' => $sub?->plan->code ?? 'starter',
                'plan_name' => $sub?->plan->name ?? 'Starter',
                'subscription_status' => $sub?->status->value ?? 'none',
                'member_count' => $memberCount,
                'active_invoices_count' => $activeInvoices,
                'suspended_at' => $org->suspended_at !== null
                    ? Carbon::parse($org->suspended_at)->toIso8601String()
                    : null,
                'suspended_reason' => $org->suspended_reason,
                'deleted_at' => $org->deleted_at?->toIso8601String(),
                'created_at' => $org->created_at?->toIso8601String(),
            ];
        }

        return response()->json(['organizations' => $items]);
    }

    public function show(int $organizationId): JsonResponse
    {
        /** @var Organization $org */
        $org = Organization::withTrashed()
            ->with(['activeSubscription.plan', 'entitlementOverrides'])
            ->findOrFail($organizationId);

        $members = OrganizationMembership::query()
            ->with('user:id,name,email,job_title,email_verified_at,suspended_at,last_login_at')
            ->where('organization_id', $org->id)
            ->orderBy('joined_at')
            ->get()
            ->map(static fn (OrganizationMembership $m): array => [
                'user_id' => $m->user_id,
                'name' => $m->user?->name,
                'email' => $m->user?->email,
                'role' => $m->role->value,
                'email_verified' => $m->user?->email_verified_at !== null,
                'suspended' => $m->user?->suspended_at !== null,
                'joined_at' => $m->joined_at,
            ]);

        $pendingInvites = OrganizationInvitation::withoutGlobalScopes()
            ->where('organization_id', $org->id)
            ->whereNull('accepted_at')
            ->where('expires_at', '>', now())
            ->orderByDesc('id')
            ->get()
            ->map(static fn (OrganizationInvitation $inv): array => [
                'id' => $inv->id,
                'email' => $inv->email,
                'role' => $inv->role->value,
                'expires_at' => $inv->expires_at->toIso8601String(),
            ]);

        $overrides = $org->entitlementOverrides
            ->map(static fn (OrganizationEntitlementOverride $o): array => [
                'id' => $o->id,
                'feature_key' => $o->feature_key,
                'value' => $o->value_json['value'] ?? $o->value_json,
                'reason' => $o->reason,
                'expires_at' => $o->expires_at?->toIso8601String(),
                'is_active' => $o->isActive(),
            ])->values();

        $sub = $org->activeSubscription;

        $stats = [
            'customers' => Customer::withoutGlobalScopes()->where('organization_id', $org->id)->where('is_sample', false)->count(),
            'active_invoices' => Invoice::withoutGlobalScopes()
                ->where('organization_id', $org->id)
                ->where('is_sample', false)
                ->whereIn('status', InvoiceStatus::activeQuotaValues())
                ->count(),
            'total_invoices' => Invoice::withoutGlobalScopes()->where('organization_id', $org->id)->where('is_sample', false)->count(),
        ];

        $recentAudit = AuditLog::query()
            ->where('organization_id', $org->id)
            ->orderByDesc('id')
            ->limit(15)
            ->get(['id', 'action', 'entity_type', 'entity_id', 'created_at'])
            ->map(static fn (AuditLog $log): array => [
                'id' => $log->id,
                'action' => $log->action,
                'entity_type' => $log->entity_type,
                'entity_id' => $log->entity_id,
                'created_at' => $log->created_at->toIso8601String(),
            ]);

        $tickets = SupportTicket::query()
            ->where('organization_id', $org->id)
            ->orderByDesc('updated_at')
            ->limit(10)
            ->get(['id', 'ticket_number', 'subject', 'status', 'priority', 'updated_at'])
            ->map(static fn (SupportTicket $t): array => [
                'id' => $t->id,
                'ticket_number' => $t->ticket_number,
                'subject' => $t->subject,
                'status' => $t->status,
                'priority' => $t->priority,
                'updated_at' => $t->updated_at->toIso8601String(),
            ]);

        return response()->json([
            'organization' => [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
                'timezone' => $org->timezone,
                'default_currency' => $org->default_currency,
                'reply_to_email' => $org->reply_to_email,
                'suspended_at' => $org->suspended_at !== null
                    ? Carbon::parse($org->suspended_at)->toIso8601String()
                    : null,
                'suspended_reason' => $org->suspended_reason,
                'deleted_at' => $org->deleted_at?->toIso8601String(),
                'created_at' => $org->created_at?->toIso8601String(),
            ],
            'subscription' => $sub !== null ? [
                'plan_code' => $sub->plan?->code,
                'plan_name' => $sub->plan?->name,
                'status' => $sub->status->value,
                'provider' => $sub->provider,
                'external_subscription_id' => $sub->external_subscription_id,
                'current_period_end' => $sub->current_period_end?->toIso8601String(),
                'cancel_at_period_end' => $sub->cancel_at_period_end,
            ] : null,
            'effective_entitlements' => $this->entitlements->all($org),
            'overrides' => $overrides,
            'members' => $members,
            'pending_invitations' => $pendingInvites,
            'stats' => $stats,
            'recent_audit' => $recentAudit,
            'tickets' => $tickets,
        ]);
    }

    public function updatePlan(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $org = Organization::withTrashed()->findOrFail($organizationId);

        $validated = $request->validate([
            'plan_code' => ['required', 'string', 'exists:plans,code'],
            'period_days' => ['nullable', 'integer', 'min:1', 'max:3650'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $plan = Plan::query()->where('code', $validated['plan_code'])->firstOrFail();
        $periodEnd = isset($validated['period_days'])
            ? now()->addDays((int) $validated['period_days'])
            : ($plan->monthly_price_cents === 0 ? null : now()->addMonth());

        $this->morService->applyPlanChange(
            organization: $org,
            targetPlan: $plan,
            provider: 'admin_comp',
            externalSubscriptionId: null,
            externalCustomerId: null,
            currentPeriodEnd: $periodEnd,
            actorId: $admin->id,
            request: $request,
        );

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.plan_updated',
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            metadata: ['plan_code' => $plan->code, 'period_end' => $periodEnd?->toIso8601String()],
            request: $request,
        );

        return response()->json([
            'message' => "{$org->name} switched to {$plan->name}.",
        ]);
    }

    public function setOverride(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $org = Organization::withTrashed()->findOrFail($organizationId);

        $validated = $request->validate([
            'feature_key' => ['required', 'string', Rule::in([
                'max_active_invoices',
                'max_team_seats',
                'monthly_ai_credits',
                'custom_sending_domain',
                'api_access',
            ])],
            'value' => ['required'],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
            'expires_at' => ['nullable', 'date', 'after:now'],
        ]);

        $key = $validated['feature_key'];
        $rawValue = $validated['value'];
        $typedValue = in_array($key, ['custom_sending_domain', 'api_access'], true)
            ? filter_var($rawValue, FILTER_VALIDATE_BOOLEAN)
            : max(0, (int) $rawValue);

        $expiresAt = isset($validated['expires_at']) ? Carbon::parse((string) $validated['expires_at']) : null;

        $override = $this->entitlements->setOverride(
            organization: $org,
            featureKey: $key,
            value: $typedValue,
            reason: trim($validated['reason']),
            expiresAt: $expiresAt,
            createdByUserId: $admin->id,
        );

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.override_set',
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            metadata: ['feature_key' => $key, 'value' => $typedValue],
            request: $request,
        );

        return response()->json([
            'message' => "Override applied: {$key} = ".json_encode($typedValue),
            'override_id' => $override->id,
        ], 201);
    }

    public function deleteOverride(Request $request, int $organizationId, int $overrideId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $override = OrganizationEntitlementOverride::query()
            ->where('organization_id', $organizationId)
            ->whereKey($overrideId)
            ->firstOrFail();

        $key = $override->feature_key;
        $override->delete();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.override_removed',
            targetType: 'organization',
            targetId: $organizationId,
            reason: 'Admin removed entitlement override',
            metadata: ['feature_key' => $key],
            request: $request,
        );

        return response()->json(['message' => "Override for {$key} removed."]);
    }

    public function addOrUpdateMember(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $org = Organization::withTrashed()->findOrFail($organizationId);

        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'role' => ['required', 'string', Rule::enum(OrganizationRole::class)],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $targetUser = User::query()->where('email', strtolower(trim($validated['email'])))->first();

        if ($targetUser === null) {
            return response()->json(['message' => 'No registered user account exists for that email address.'], 404);
        }

        OrganizationMembership::query()->updateOrCreate(
            ['organization_id' => $org->id, 'user_id' => $targetUser->id],
            ['role' => $validated['role'], 'joined_at' => now()]
        );

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.member_upserted',
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            metadata: ['user_id' => $targetUser->id, 'email' => $targetUser->email, 'role' => $validated['role']],
            request: $request,
        );

        return response()->json([
            'message' => "{$targetUser->email} assigned role '{$validated['role']}' in {$org->name}.",
        ]);
    }

    public function removeMember(Request $request, int $organizationId, int $userId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $membership = OrganizationMembership::query()
            ->where('organization_id', $organizationId)
            ->where('user_id', $userId)
            ->firstOrFail();

        $oldRole = $membership->role->value;
        $membership->delete();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.member_removed',
            targetType: 'organization',
            targetId: $organizationId,
            reason: trim($validated['reason']),
            metadata: ['user_id' => $userId, 'previous_role' => $oldRole],
            request: $request,
        );

        return response()->json(['message' => 'Member removed from workspace.']);
    }

    public function toggleSuspend(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $org = Organization::withTrashed()->findOrFail($organizationId);
        $wasSuspended = $org->suspended_at !== null;

        if ($wasSuspended) {
            $org->forceFill([
                'suspended_at' => null,
                'suspended_reason' => null,
            ])->save();

            $action = 'admin.organization.unsuspended';
            $message = "{$org->name} has been unsuspended.";
        } else {
            $org->forceFill([
                'suspended_at' => now(),
                'suspended_reason' => trim($validated['reason']),
            ])->save();

            $action = 'admin.organization.suspended';
            $message = "{$org->name} has been suspended.";
        }

        $this->platformAudit->log(
            admin: $admin,
            action: $action,
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            request: $request,
        );

        return response()->json([
            'message' => $message,
            'suspended' => ! $wasSuspended,
        ]);
    }

    public function restore(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $org = Organization::onlyTrashed()->findOrFail($organizationId);
        $org->restore();
        $org->forceFill(['deleted_by_user_id' => null])->save();

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.restored',
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            request: $request,
        );

        return response()->json([
            'message' => "{$org->name} restored and active again.",
        ]);
    }

    public function impersonate(Request $request, int $organizationId): JsonResponse
    {
        $admin = $request->user();
        if (! $admin instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $org = Organization::query()->findOrFail($organizationId);

        /** @var OrganizationMembership|null $targetMembership */
        $targetMembership = OrganizationMembership::query()
            ->with('user')
            ->where('organization_id', $org->id)
            ->orderByRaw("CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'finance' THEN 3 ELSE 4 END")
            ->first();

        $targetUser = $targetMembership?->user;

        if (! $targetUser instanceof User) {
            return response()->json([
                'message' => 'This workspace has no active members to inspect as. Add a member first.',
            ], 422);
        }

        $expiresAt = now()->addMinutes(60);
        $newToken = $targetUser->createToken(
            name: "support-readonly-admin-{$admin->id}",
            abilities: [
                'support:read_only',
                "impersonate_org:{$org->id}",
                "impersonator:{$admin->id}",
            ],
            expiresAt: $expiresAt,
        );

        $this->platformAudit->log(
            admin: $admin,
            action: 'admin.organization.impersonated',
            targetType: 'organization',
            targetId: $org->id,
            reason: trim($validated['reason']),
            metadata: [
                'impersonated_user_id' => $targetUser->id,
                'impersonated_email' => $targetUser->email,
                'read_only' => true,
                'expires_at' => $expiresAt->toIso8601String(),
            ],
            request: $request,
        );

        return response()->json([
            'token' => $newToken->plainTextToken,
            'organization_id' => $org->id,
            'organization_name' => $org->name,
            'impersonated_user' => [
                'id' => $targetUser->id,
                'name' => $targetUser->name,
                'email' => $targetUser->email,
            ],
            'read_only' => true,
            'expires_at' => $expiresAt->toIso8601String(),
        ]);
    }
}
