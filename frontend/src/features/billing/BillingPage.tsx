import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { EntitlementsResponse, PlanItem } from '../../types/api';
import { useAuth, useCan } from '../auth/authContext';
import { getPaddle } from '../../utils/paddle';

interface CheckoutResponse {
  mode: 'instant' | 'hosted' | 'paddle_overlay';
  checkout_url: string | null;
  transaction_id?: string | null;
  customer_email?: string | null;
  message: string;
}

interface PortalResponse {
  supported: boolean;
  portal_url: string | null;
  message: string;
}

function UsageMeter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const safeLimit = Math.max(1, limit);
  const pct = Math.min(100, Math.round((used / safeLimit) * 100));
  const atCap = used >= limit;

  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-canvas p-3.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink-muted">{label}</span>
        <span className={`font-financial font-semibold ${atCap ? 'text-red-700' : 'text-ink'}`}>
          {used} / {limit}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full transition-all ${
            atCap ? 'bg-red-600' : pct >= 80 ? 'bg-amber-500' : 'bg-brand-600'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function BillingPage() {
  const { activeOrganization } = useAuth();
  const canManageBilling = useCan('billing.manage');
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const checkoutSuccess = searchParams.get('checkout') === 'success';

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingPlanCode, setPendingPlanCode] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const ptxn = searchParams.get('_ptxn');

  useEffect(() => {
    if (!ptxn) return;
    void getPaddle().catch((err) => {
      setError(err instanceof Error ? err.message : 'Unable to open Paddle checkout.');
    });
  }, [ptxn]);

  const { data: plansPayload } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: async () => {
      const res = await apiClient.get<{ driver?: string; plans: PlanItem[] }>('/billing/plans');
      return res.data;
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

  const invalidateBilling = () => {
    void queryClient.invalidateQueries({ queryKey: ['billing-entitlements', activeOrganization?.id] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const checkoutMutation = useMutation({
    mutationFn: async (planCode: string) => {
      setPendingPlanCode(planCode);
      const res = await apiClient.post<CheckoutResponse>('/billing/checkout', {
        plan_code: planCode,
      });
      return res.data;
    },
    onSuccess: (result) => {
    setError(null);
    setPendingPlanCode(null);

    if (result.mode === 'paddle_overlay' && result.transaction_id) {
      void getPaddle()
        .then((paddle) => {
          paddle.Checkout.open({
            transactionId: result.transaction_id!,
            customer: result.customer_email
              ? { email: result.customer_email }
              : undefined,
            settings: {
              displayMode: 'overlay',
              theme: 'light',
              successUrl: `${window.location.origin}/billing?checkout=success`,
            },
          });
        })
        .catch((err) => {
          if (result.checkout_url) {
            window.location.assign(result.checkout_url);
            return;
          }

          setError(
            err instanceof Error
              ? err.message
              : 'Unable to open Paddle checkout.'
          );
        });

      return;
    }

    if (result.mode === 'hosted' && result.checkout_url) {
      window.location.assign(result.checkout_url);
      return;
    }

    setNotice(result.message);
    invalidateBilling();
  },
    onError: (err) => {
      setPendingPlanCode(null);
      setError(getApiErrorMessage(err));
    },
  });

  const portalMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<PortalResponse>('/billing/portal');
      return res.data;
    },
    onSuccess: (result) => {
      setError(null);
      if (result.supported && result.portal_url) {
        window.open(result.portal_url, '_blank', 'noopener,noreferrer');
        return;
      }
      setNotice(result.message);
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>('/billing/cancel');
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setConfirmCancel(false);
      setNotice(msg);
      invalidateBilling();
    },
    onError: (err) => {
      setConfirmCancel(false);
      setError(getApiErrorMessage(err));
    },
  });

  const subscription = entitlementsData?.subscription;
  const activePlanCode = subscription?.plan_code ?? 'starter';
  const activePriceCents = subscription?.monthly_price_cents ?? 0;
  const isPaidPlan = activePriceCents > 0;
  const billingDriver = entitlementsData?.billing_driver ?? plansPayload?.driver ?? 'manual';
  const usage = entitlementsData?.usage;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Plans &amp; Entitlements
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Transparent tier scaling with automated global tax invoicing and per-workspace quotas.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink-muted">
          <CreditCard className="h-3.5 w-3.5 text-brand-600" />
          Billing mode: <span className="capitalize text-ink">{billingDriver}</span>
        </span>
      </div>

      {checkoutSuccess ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Checkout completed. Your subscription entitlements will sync automatically as soon as the payment webhook confirms.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              searchParams.delete('checkout');
              setSearchParams(searchParams, { replace: true });
              invalidateBilling();
            }}
            className="font-semibold text-emerald-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {subscription?.status === 'past_due' ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <div className="font-semibold">Payment past due — grace period active</div>
            <p className="mt-0.5">
              Update your payment method in the billing portal
              {subscription.grace_period_ends_at
                ? ` before ${subscription.grace_period_ends_at.slice(0, 10)}`
                : ''}{' '}
              to prevent interruption of paid quotas.
            </p>
          </div>
        </div>
      ) : null}

      {/* Active Subscription & Live Usage Meters */}
      <div className="space-y-5 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Active Subscription
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-ink">
                {subscription?.plan_name ?? 'Starter'}
              </span>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold uppercase text-brand-700">
                {(subscription?.status ?? 'active').replace('_', ' ')}
              </span>
              {subscription?.cancel_at_period_end ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Cancels {subscription.current_period_end?.slice(0, 10) ?? 'at period end'}
                </span>
              ) : null}
            </div>
            {subscription?.current_period_end && isPaidPlan && !subscription.cancel_at_period_end ? (
              <p className="mt-1 text-xs text-ink-muted">
                Current billing period renews on{' '}
                <span className="font-financial font-semibold text-ink">
                  {subscription.current_period_end.slice(0, 10)}
                </span>
              </p>
            ) : null}
          </div>

          {canManageBilling && isPaidPlan ? (
            <div className="flex flex-wrap items-center gap-2">
              {billingDriver !== 'manual' ? (
                <button
                  type="button"
                  disabled={portalMutation.isPending}
                  onClick={() => portalMutation.mutate()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-60"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {portalMutation.isPending ? 'Opening…' : 'Manage Billing Portal'}
                </button>
              ) : null}

              {!subscription?.cancel_at_period_end ? (
                confirmCancel ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate()}
                      className="inline-flex min-h-9 items-center rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {cancelMutation.isPending ? 'Scheduling…' : 'Confirm Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="inline-flex min-h-9 items-center rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                    >
                      Keep Plan
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="inline-flex min-h-9 items-center rounded-md border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    Cancel Subscription
                  </button>
                )
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <UsageMeter
            label="Active Unpaid Invoices"
            used={usage?.active_invoices_used ?? 0}
            limit={usage?.max_active_invoices ?? Number(entitlementsData?.entitlements.max_active_invoices ?? 10)}
          />
          <UsageMeter
            label="Team Seats (Incl. Pending)"
            used={usage?.team_seats_used ?? 1}
            limit={usage?.max_team_seats ?? Number(entitlementsData?.entitlements.max_team_seats ?? 2)}
          />
          <UsageMeter
            label="Monthly AI Credits"
            used={usage?.ai_credits_used ?? 0}
            limit={usage?.monthly_ai_credits ?? Number(entitlementsData?.entitlements.monthly_ai_credits ?? 50)}
          />
        </div>
      </div>

      {/* Public Plan Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plansPayload?.plans.map((plan) => {
          const isCurrent = plan.code === activePlanCode;
          const monthlyPrice = (plan.monthly_price_cents / 100).toFixed(0);
          const isUpgrade = plan.monthly_price_cents > activePriceCents;
          const isSubmittingThis = checkoutMutation.isPending && pendingPlanCode === plan.code;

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
                  <span className="text-xs text-ink-muted">
                    {plan.monthly_price_cents === 0 ? '/ forever' : '/ month'}
                  </span>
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
                disabled={isCurrent || !canManageBilling || checkoutMutation.isPending}
                onClick={() => checkoutMutation.mutate(plan.code)}
                className={[
                  'mt-6 min-h-10 w-full rounded-md px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-60',
                  isCurrent
                    ? 'cursor-default border border-line bg-canvas text-ink-muted'
                    : isUpgrade
                      ? 'bg-brand-600 text-white hover:bg-brand-700'
                      : 'border border-line bg-canvas text-ink hover:bg-slate-100',
                ].join(' ')}
              >
                {isCurrent
                  ? 'Current Plan'
                  : !canManageBilling
                    ? 'Owner Only'
                    : isSubmittingThis
                      ? 'Processing…'
                      : isUpgrade
                        ? `Upgrade to ${plan.name}`
                        : `Switch to ${plan.name}`}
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
            <h2 className="text-sm font-semibold text-ink">
              Need a Custom Financial Operations Solution?
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Bespoke invoice limits, dedicated onboarding, or multi-entity workflows are provisioned directly onto your workspace via per-entity entitlement overrides.
            </p>
          </div>
        </div>
        <Link
          to="/contact"
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
        >
          Request Custom Quote
        </Link>
      </div>
    </div>
  );
}