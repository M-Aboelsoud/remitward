import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileText, ShieldCheck } from 'lucide-react';
import { apiClient } from '../../api/client';
import type { EntitlementsResponse, OrganizationDetail } from '../../types/api';
import { useAuth, useCan } from '../auth/authContext';

interface OrganizationShowResponse {
  organization: OrganizationDetail;
  role: string;
}

export function DashboardPage() {
  const { activeOrganization } = useAuth();
  const canConfigureOrg = useCan('org.settings.write');

  const { data: orgData } = useQuery({
    queryKey: ['organization', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<OrganizationShowResponse>('/organization');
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

  const currency = orgData?.organization.default_currency ?? 'USD';
  const onboardingIncomplete =
    orgData?.organization.onboarding_step && orgData.organization.onboarding_step !== 'completed';

  const kpis = [
    { label: 'Total Outstanding', value: `${currency} 0.00`, sub: '0 open invoices', tone: 'text-ink' },
    { label: 'Overdue Receivables', value: `${currency} 0.00`, sub: '0 past due date', tone: 'text-red-700' },
    { label: 'Active Promises', value: `${currency} 0.00`, sub: '0 tracked commitments', tone: 'text-amber-700' },
    { label: 'Awaiting Approval', value: '0', sub: '0 AI drafts queued', tone: 'text-brand-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            AR Command Center
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Entity currency: <span className="font-financial font-medium text-ink">{currency}</span>
            {' · '}
            Timezone: <span className="font-medium text-ink">{orgData?.organization.timezone ?? 'UTC'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Plan: {entitlementsData?.subscription?.plan_name ?? 'Starter'}
          </span>
          <span className="font-financial inline-flex items-center rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted">
            Quota: {String(entitlementsData?.entitlements.max_active_invoices ?? 50)} active invoices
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

      {/* Financial KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-line bg-surface p-5 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{kpi.label}</div>
            <div className={`font-financial mt-2 text-2xl font-semibold tracking-tight ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-ink-muted">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Operational Readiness Panels */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <FileText className="h-4 w-4 text-brand-600" />
            <span>Aging Distribution (0–30 / 31–60 / 61–90 / 90+)</span>
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            Deterministic invoice balances and aging buckets activate automatically as soon as your first invoices are created or imported in Milestone 2.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Clock className="h-4 w-4 text-emerald-600" />
            <span>Foundation Controls Active</span>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-ink-muted">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Hard multi-tenant isolation enforced on every API query
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              4-tier capability RBAC active (Owner, Admin, Finance, Read-Only)
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Immutable audit logging recording organization &amp; access events
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}