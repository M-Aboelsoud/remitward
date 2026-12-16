import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Building2,
  Cpu,
  FileText,
  LifeBuoy,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import type { AdminOverviewResponse } from '../../types/api';

export function AdminOverviewTab({
  onJumpToTickets,
}: {
  onJumpToTickets: () => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const res = await apiClient.get<AdminOverviewResponse>('/admin/overview');
      return res.data;
    },
  });

  if (isLoading || !data) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">
        Loading platform telemetry…
      </div>
    );
  }

  const m = data.metrics;

  return (
    <div className="space-y-6">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Workspaces</span>
            <Building2 className="h-4 w-4 text-brand-600" />
          </div>
          <div className="font-financial mt-2 text-2xl font-bold text-ink">
            {m.active_organizations}
          </div>
          <p className="mt-1 text-[11px] text-ink-muted">
            {m.suspended_organizations} suspended · {m.deleted_organizations} soft-deleted (30d)
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Registered Users</span>
            <Users className="h-4 w-4 text-brand-600" />
          </div>
          <div className="font-financial mt-2 text-2xl font-bold text-ink">
            {m.total_users}
          </div>
          <p className="mt-1 text-[11px] text-ink-muted">
            {m.verified_users} verified · {m.suspended_users} suspended
          </p>
        </div>

        <button
          type="button"
          onClick={onJumpToTickets}
          className="rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand-600"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Support Queue</span>
            <LifeBuoy className="h-4 w-4 text-amber-600" />
          </div>
          <div className="font-financial mt-2 text-2xl font-bold text-ink">
            {m.open_tickets} <span className="text-sm font-medium text-ink-muted">open</span>
          </div>
          <p className="mt-1 text-[11px] text-ink-muted">
            {m.in_progress_tickets} active ·{' '}
            <span className={m.urgent_tickets > 0 ? 'font-semibold text-red-700' : ''}>
              {m.urgent_tickets} urgent
            </span>
          </p>
        </button>

        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Monthly AI &amp; Jobs</span>
            <Cpu className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="font-financial mt-2 text-2xl font-bold text-ink">
            ${m.monthly_ai_cost_usd.toFixed(4)}
          </div>
          <p className="mt-1 text-[11px] text-ink-muted">
            {m.monthly_ai_events} AI calls this month ·{' '}
            <span className={m.failed_jobs > 0 ? 'font-semibold text-red-700' : ''}>
              {m.failed_jobs} failed jobs
            </span>
          </p>
        </div>
      </div>

      {/* Plan Distribution & Live Ledger Footnote */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Subscription Plan Distribution</h2>
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <FileText className="h-3.5 w-3.5" />
              {m.total_live_invoices} live invoices
            </span>
          </div>

          {data.plan_breakdown.length > 0 ? (
            <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
              {data.plan_breakdown.map((row) => (
                <li key={row.code} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-ink">{row.name}</span>
                    <span className="ml-2 font-mono text-[11px] text-ink-muted">{row.code}</span>
                  </div>
                  <span className="font-financial rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold text-brand-700">
                    {row.count}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-ink-muted">No subscriptions recorded yet.</p>
          )}

          {m.failed_jobs > 0 ? (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {m.failed_jobs} background job(s) failed. Run <code className="font-mono">php artisan queue:failed</code> on the VPS to inspect.
              </span>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Queue health normal — zero failed background jobs.</span>
            </div>
          )}
        </section>

        {/* Recent Platform Admin Audit Trail */}
        <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <Activity className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-ink">Recent Super-Admin Actions</h2>
          </div>

          {data.recent_admin_logs.length > 0 ? (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {data.recent_admin_logs.map((log) => (
                <li key={log.id} className="space-y-1 px-5 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-brand-700">
                      {log.action}
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">
                      {log.created_at.replace('T', ' ').slice(0, 16)}
                    </span>
                  </div>
                  <div className="text-ink">
                    <strong>{log.admin_name}</strong> · {log.target_type}
                    {log.target_id !== null ? ` #${log.target_id}` : ''}
                  </div>
                  {log.reason ? (
                    <p className="text-[11px] text-ink-muted">Reason: {log.reason}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6 text-xs text-ink-muted">
              No administrative interventions logged yet.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}