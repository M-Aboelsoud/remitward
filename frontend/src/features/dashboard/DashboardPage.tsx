import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FilePlus2,
  PauseCircle,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { StatusBadge } from '../../components/finance/StatusBadge';
import type { DashboardSummaryResponse, EntitlementsResponse, OrganizationDetail } from '../../types/api';
import { formatActionLabel, formatMoney } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

interface OrganizationShowResponse {
  organization: OrganizationDetail;
  role: string;
}

const BUCKET_COLORS: Record<string, string> = {
  current: 'bg-emerald-500',
  days_1_30: 'bg-amber-400',
  days_31_60: 'bg-amber-600',
  days_61_90: 'bg-orange-600',
  days_90_plus: 'bg-red-600',
};

export function DashboardPage() {
  const { activeOrganization } = useAuth();
  const canConfigureOrg = useCan('org.settings.write');
  const canWriteInvoices = useCan('invoices.write');

  const { data: orgData } = useQuery({
    queryKey: ['organization', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<OrganizationShowResponse>('/organization');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: summary, isLoading } = useQuery({
    queryKey: ['dashboard-summary', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<DashboardSummaryResponse>('/dashboard/summary');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: entitlementsData } = useQuery({
    queryKey: ['billing-entitlements', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<EntitlementsResponse>('/billing/entitlements');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const currency = summary?.currency ?? orgData?.organization.default_currency ?? 'USD';
  const onboardingIncomplete =
    orgData?.organization.onboarding_step && orgData.organization.onboarding_step !== 'completed';

  const kpis = [
    {
      label: 'Total Outstanding',
      value: formatMoney(summary?.kpis.total_outstanding ?? '0.00', currency),
      sub: `${summary?.kpis.open_invoice_count ?? 0} unpaid invoice(s)`,
      tone: 'text-ink',
    },
    {
      label: 'Overdue Receivables',
      value: formatMoney(summary?.kpis.total_overdue ?? '0.00', currency),
      sub: `${summary?.kpis.overdue_invoice_count ?? 0} past due date`,
      tone: Number(summary?.kpis.total_overdue ?? 0) > 0 ? 'text-red-700' : 'text-ink',
    },
    {
      label: 'Collected This Month',
      value: formatMoney(summary?.kpis.collected_this_month ?? '0.00', currency),
      sub: `Ledger receipts (${summary?.as_of_date?.slice(0, 7) ?? 'MTD'})`,
      tone: 'text-emerald-700',
    },
    {
      label: 'Active Disputes & Accounts',
      value: String(summary?.kpis.disputed_invoice_count ?? 0),
      sub: `Disputed · ${summary?.kpis.active_customer_count ?? 0} customer(s)`,
      tone: (summary?.kpis.disputed_invoice_count ?? 0) > 0 ? 'text-amber-700' : 'text-ink',
    },
  ];


  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            AR Command Center
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Base currency <span className="font-financial font-medium text-ink">{currency}</span>
            {' · '}
            As of <span className="font-financial text-ink">{summary?.as_of_date ?? '—'}</span> ({summary?.timezone ?? 'UTC'})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWriteInvoices ? (
            <>
              <Link
                to="/customers"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Customer
              </Link>
              <Link
                to="/invoices"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                New Invoice
              </Link>
            </>
          ) : null}
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {entitlementsData?.subscription?.plan_name ?? 'Starter'} ({String(entitlementsData?.entitlements.max_active_invoices ?? 50)} cap)
          </span>
        </div>
      </div>

      {onboardingIncomplete && canConfigureOrg ? (
        <div className="flex flex-col gap-3 rounded-xl border border-brand-100 bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-brand-900">Complete your workspace onboarding</h2>
            <p className="mt-0.5 text-xs text-brand-700">
              Confirm your billing defaults and collection guardrails in under two minutes.
            </p>
          </div>
          <Link
            to="/onboarding"
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Resume Setup
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-line bg-surface p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{kpi.label}</div>
            <div className={`font-financial mt-2 text-2xl font-semibold tracking-tight ${kpi.tone}`}>
              {isLoading ? '—' : kpi.value}
            </div>
            <div className="mt-1 text-xs text-ink-muted">{kpi.sub}</div>
          </div>
        ))}
      </div>

       {/* Collections & Guardrail Pulse */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link
          to="/queue"
          className="flex items-center justify-between rounded-xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-brand-600/50"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Queued Follow-Ups
            </div>
            <div className="font-financial mt-1 text-xl font-semibold text-brand-700">
              {isLoading ? '—' : summary?.kpis.pending_collection_tasks_count ?? 0}
            </div>
            <div className="text-xs text-ink-muted">Awaiting draft or approval</div>
          </div>
          <ArrowRight className="h-4 w-4 text-ink-muted" />
        </Link>

        <Link
          to="/collections/cases"
          className="flex items-center justify-between rounded-xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-brand-600/50"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Active Promises
            </div>
            <div className="font-financial mt-1 text-xl font-semibold text-ink">
              {isLoading ? '—' : formatMoney(summary?.kpis.active_promises_amount ?? '0.00', currency)}
            </div>
            <div className="text-xs text-ink-muted">
              {summary?.kpis.active_promises_count ?? 0} active
              {(summary?.kpis.broken_promises_count ?? 0) > 0 ? (
                <span className="ml-1.5 font-semibold text-red-700">
                  · {summary?.kpis.broken_promises_count} broken
                </span>
              ) : null}
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-ink-muted" />
        </Link>

        <Link
          to="/collections/rules"
          className="flex items-center justify-between rounded-xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-brand-600/50"
        >
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Cadence &amp; Suppression
            </div>
            <div className="mt-1 text-sm font-semibold text-emerald-700">Guardrails Active</div>
            <div className="text-xs text-ink-muted">Auto-halts on paid, paused, or disputed</div>
          </div>
          <ArrowRight className="h-4 w-4 text-ink-muted" />
        </Link>
      </div>

      {/* Multi-currency notice when an org holds invoices in 2+ currencies */}
      {summary && summary.currency_breakdown.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs text-ink-muted">
          <span className="font-semibold text-ink">Exposure by Currency:</span>
          {summary.currency_breakdown.map((entry) => (
            <span
              key={entry.currency}
              className="font-financial rounded border border-line bg-canvas px-2 py-0.5 font-medium text-ink"
            >
              {formatMoney(entry.outstanding_amount, entry.currency)}
            </span>
          ))}
        </div>
      ) : null}

      {/* Aging Distribution + Recent Audit Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs xl:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">Accounts Receivable Aging</h2>
              <p className="text-xs text-ink-muted">Unpaid balances grouped by days past due date</p>
            </div>
            <Link to="/invoices" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              View ledger →
            </Link>
          </div>

          <div className="mt-5 space-y-3.5">
            {(summary?.aging_buckets ?? []).map((bucket) => (
              <div key={bucket.key}>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink">
                    {bucket.label}{' '}
                    <span className="text-ink-muted">({bucket.count})</span>
                  </span>
                  <span className="font-financial font-semibold text-ink">
                    {formatMoney(bucket.amount, currency)}{' '}
                    <span className="font-normal text-ink-muted">({bucket.share_percent}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${BUCKET_COLORS[bucket.key] ?? 'bg-brand-600'}`}
                    style={{ width: `${Math.min(100, bucket.share_percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs xl:col-span-5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-ink">Recent Audit Activity</h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">Immutable operational trail</p>

          {summary && summary.recent_activity.length > 0 ? (
            <ul className="mt-4 divide-y divide-line">
              {summary.recent_activity.map((event) => (
                <li key={event.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-ink">{formatActionLabel(event.action)}</div>
                    <div className="text-ink-muted">
                      {event.actor_name} · {event.entity_type}
                      {event.entity_id ? ` #${event.entity_id}` : ''}
                    </div>
                  </div>
                  <span className="font-financial shrink-0 text-[11px] text-ink-muted">
                    {event.created_at ? event.created_at.slice(0, 10) : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">No recorded operational events yet.</p>
          )}
        </section>
      </div>

      {/* Priority Overdue Queue */}
      <section className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <div>
              <h2 className="text-sm font-semibold text-ink">Priority Overdue Invoices</h2>
              <p className="text-xs text-ink-muted">Ranked by highest outstanding balance and aging</p>
            </div>
          </div>
          <Link
            to="/invoices"
            className="text-xs font-semibold text-brand-600 hover:text-brand-700"
          >
            Open Invoices &amp; Ledger →
          </Link>
        </div>

        {summary && summary.top_overdue_invoices.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {summary.top_overdue_invoices.map((item) => (
                <div key={item.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-financial text-xs font-semibold text-brand-700">
                        {item.invoice_number}
                      </div>
                      <div className="text-sm font-semibold text-ink">{item.customer_name}</div>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-financial font-semibold text-red-700">
                      {item.days_overdue}d overdue · Due {item.due_date}
                    </span>
                    <span className="font-financial text-sm font-semibold text-ink">
                      {formatMoney(item.outstanding_amount, item.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-3">Invoice</th>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Due Date</th>
                    <th className="px-5 py-3">Aging</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {summary.top_overdue_invoices.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3 font-financial text-xs font-semibold text-brand-700">
                        {item.invoice_number}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1.5 font-medium text-ink">
                          <span>{item.customer_name}</span>
                          {item.collections_paused ? (
                            <span title="Collections paused">
                              <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-financial text-xs text-ink-muted">
                        {item.due_date}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-financial text-xs font-semibold text-red-700">
                        {item.days_overdue}d past due
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-financial font-semibold text-ink">
                        {formatMoney(item.outstanding_amount, item.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-6 text-center text-sm text-ink-muted">
            No overdue invoices right now. Issue an invoice or record customer accounts to begin tracking aging.
          </div>
        )}
      </section>
    </div>
  );
}