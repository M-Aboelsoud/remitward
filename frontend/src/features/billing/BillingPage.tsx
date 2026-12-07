import { useQuery } from '@tanstack/react-query';
import { Check, Sparkles } from 'lucide-react';
import { apiClient } from '../../api/client';
import type { EntitlementsResponse, PlanItem } from '../../types/api';
import { useAuth } from '../auth/authContext';

export function BillingPage() {
  const { activeOrganization } = useAuth();

  const { data: plansData } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: async () => {
      const res = await apiClient.get<{ plans: PlanItem[] }>('/billing/plans');
      return res.data.plans;
    },
  });

  const { data: entitlementsData } = useQuery({
    queryKey: ['billing-entitlements', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<EntitlementsResponse>('/billing/entitlements');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const activePlanCode = entitlementsData?.subscription?.plan_code;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Plans &amp; Entitlements</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Transparent tier scaling plus case-by-case custom entitlements for complex finance teams.
        </p>
      </div>

      {/* Active Subscription Banner */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Active Plan</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-lg font-semibold text-ink">
                {entitlementsData?.subscription?.plan_name ?? 'Starter'}
              </span>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold uppercase text-brand-700">
                {entitlementsData?.subscription?.status ?? 'trialing'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:flex sm:gap-6">
            <div>
              <div className="text-xs text-ink-muted">Active Invoices</div>
              <div className="font-financial text-base font-semibold text-ink">
                {String(entitlementsData?.entitlements.max_active_invoices ?? '—')}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">Team Seats</div>
              <div className="font-financial text-base font-semibold text-ink">
                {String(entitlementsData?.entitlements.max_team_seats ?? '—')}
              </div>
            </div>
            <div>
              <div className="text-xs text-ink-muted">Monthly AI Credits</div>
              <div className="font-financial text-base font-semibold text-ink">
                {String(entitlementsData?.entitlements.monthly_ai_credits ?? '—')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Public Plan Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plansData?.map((plan) => {
          const isCurrent = plan.code === activePlanCode;
          const monthlyPrice = (plan.monthly_price_cents / 100).toFixed(0);

          return (
            <div
              key={plan.code}
              className={[
                'flex flex-col justify-between rounded-xl border bg-surface p-5 shadow-xs',
                isCurrent ? 'border-brand-600 ring-1 ring-brand-600' : 'border-line',
              ].join(' ')}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-ink">{plan.name}</h2>
                  {isCurrent ? (
                    <span className="rounded bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                      Current
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="font-financial text-2xl font-bold text-ink">${monthlyPrice}</span>
                  <span className="text-xs text-ink-muted">/ month</span>
                </div>
                <ul className="mt-4 space-y-2 text-xs text-ink-muted">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="font-financial font-medium text-ink">
                      {String(plan.entitlements.max_active_invoices)}
                    </span>{' '}
                    active invoices
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="font-financial font-medium text-ink">
                      {String(plan.entitlements.max_team_seats)}
                    </span>{' '}
                    team seats
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="font-financial font-medium text-ink">
                      {String(plan.entitlements.monthly_ai_credits)}
                    </span>{' '}
                    AI credits / mo
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                className={[
                  'mt-6 min-h-10 w-full rounded-md px-3 py-2 text-xs font-semibold transition-colors',
                  isCurrent
                    ? 'cursor-default border border-line bg-canvas text-ink-muted'
                    : 'bg-brand-600 text-white hover:bg-brand-700',
                ].join(' ')}
              >
                {isCurrent ? 'Current Plan' : 'Upgrade (Billing Launch)'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Custom Solutions Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink">Need a Custom Financial Operations Solution?</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Bespoke invoice limits, dedicated ERP integrations, or tailored division workflows are provisioned directly onto your workspace via per-entity entitlement overrides.
            </p>
          </div>
        </div>
        <a
          href="mailto:hello@remitward.com?subject=Custom%20RemitWard%20Solution"
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
        >
          Request Custom Quote
        </a>
      </div>
    </div>
  );
}