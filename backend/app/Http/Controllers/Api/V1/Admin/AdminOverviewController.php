<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Admin;

use App\Domains\Admin\Models\PlatformAuditLog;
use App\Domains\Billing\Models\Plan;
use App\Domains\Billing\Models\Subscription;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Support\Models\SupportTicket;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class AdminOverviewController extends Controller
{
    public function summary(): JsonResponse
    {
        $activeOrgs = Organization::query()->whereNull('suspended_at')->count();
        $suspendedOrgs = Organization::query()->whereNotNull('suspended_at')->count();
        $deletedOrgs = Organization::onlyTrashed()->count();

        $totalUsers = User::query()->count();
        $verifiedUsers = User::query()->whereNotNull('email_verified_at')->count();
        $suspendedUsers = User::query()->whereNotNull('suspended_at')->count();

        $openTickets = SupportTicket::query()->where('status', 'open')->count();
        $inProgressTickets = SupportTicket::query()->whereIn('status', ['in_progress', 'waiting_on_customer'])->count();
        $urgentTickets = SupportTicket::query()
            ->whereIn('status', ['open', 'in_progress'])
            ->where('priority', 'urgent')
            ->count();

        // Latest subscription per active organization for plan distribution
        $latestSubIds = Subscription::query()
            ->selectRaw('MAX(id) as id')
            ->groupBy('organization_id')
            ->pluck('id');

        $planRows = Subscription::query()
            ->whereIn('subscriptions.id', $latestSubIds)
            ->join('plans', 'plans.id', '=', 'subscriptions.plan_id')
            ->selectRaw('plans.code, plans.name, COUNT(*) as org_count')
            ->groupBy('plans.code', 'plans.name')
            ->get();

        $planBreakdown = $planRows->map(static fn ($row): array => [
            'code' => (string) $row->getAttribute('code'),
            'name' => (string) $row->getAttribute('name'),
            'count' => (int) $row->getAttribute('org_count'),
        ])->values();

        $failedJobsCount = Schema::hasTable('failed_jobs')
            ? DB::table('failed_jobs')->count()
            : 0;

        $monthlyAiEvents = Schema::hasTable('ai_events')
            ? DB::table('ai_events')->where('created_at', '>=', now()->startOfMonth())->count()
            : 0;

        $monthlyAiCostUsd = 0.0;
        if (Schema::hasTable('ai_events') && Schema::hasColumn('ai_events', 'estimated_cost_usd')) {
            $monthlyAiCostUsd = (float) DB::table('ai_events')
                ->where('created_at', '>=', now()->startOfMonth())
                ->sum('estimated_cost_usd');
        }

        $totalInvoices = Invoice::withoutGlobalScopes()->where('is_sample', false)->count();

        $recentAdminLogs = PlatformAuditLog::query()
            ->with('admin:id,name,email')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(static fn (PlatformAuditLog $log): array => [
                'id' => $log->id,
                'admin_name' => $log->admin->name ?? 'System',
                'admin_email' => $log->admin?->email,
                'action' => $log->action,
                'target_type' => $log->target_type,
                'target_id' => $log->target_id,
                'reason' => $log->reason,
                'metadata' => $log->metadata_json,
                'created_at' => $log->created_at->toIso8601String(),
            ]);

        $plans = Plan::query()
            ->orderBy('monthly_price_cents')
            ->get(['id', 'code', 'name', 'monthly_price_cents', 'is_public']);

        return response()->json([
            'metrics' => [
                'active_organizations' => $activeOrgs,
                'suspended_organizations' => $suspendedOrgs,
                'deleted_organizations' => $deletedOrgs,
                'total_users' => $totalUsers,
                'verified_users' => $verifiedUsers,
                'suspended_users' => $suspendedUsers,
                'open_tickets' => $openTickets,
                'in_progress_tickets' => $inProgressTickets,
                'urgent_tickets' => $urgentTickets,
                'failed_jobs' => $failedJobsCount,
                'monthly_ai_events' => $monthlyAiEvents,
                'monthly_ai_cost_usd' => round($monthlyAiCostUsd, 4),
                'total_live_invoices' => $totalInvoices,
            ],
            'plan_breakdown' => $planBreakdown,
            'available_plans' => $plans,
            'recent_admin_logs' => $recentAdminLogs,
        ]);
    }
}
