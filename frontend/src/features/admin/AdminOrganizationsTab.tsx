import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  Eye,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  AdminOrgDetailResponse,
  AdminOrgSummary,
  OrganizationRole,
} from '../../types/api';
import { useAuth } from '../auth/authContext';

const OVERRIDE_KEYS = [
  { key: 'max_active_invoices', label: 'Max Active Invoices (number)', isBool: false },
  { key: 'max_team_seats', label: 'Max Team Seats (number)', isBool: false },
  { key: 'monthly_ai_credits', label: 'Monthly AI Credits (number)', isBool: false },
  { key: 'custom_sending_domain', label: 'Custom Sending Domain (true/false)', isBool: true },
  { key: 'api_access', label: 'API Access (true/false)', isBool: true },
] as const;

export function AdminOrganizationsTab({
  selectedOrgId,
  onSelectOrgId,
  availablePlans,
}: {
  selectedOrgId: number | null;
  onSelectOrgId: (id: number | null) => void;
  availablePlans: { code: string; name: string; monthly_price_cents: number }[];
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { startImpersonation } = useAuth();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'deleted'>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reason input shared for quick governance buttons (suspend / restore / impersonate)
  const [govReason, setGovReason] = useState('');

  // Comp / plan switch form
  const [planCode, setPlanCode] = useState('growth');
  const [periodDays, setPeriodDays] = useState('30');
  const [planReason, setPlanReason] = useState('');

  // Entitlement override form
  const [overrideKey, setOverrideKey] = useState<string>('max_active_invoices');
  const [overrideValue, setOverrideValue] = useState('500');
  const [overrideReason, setOverrideReason] = useState('');

  // Member rescue form
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<OrganizationRole>('owner');
  const [memberReason, setMemberReason] = useState('');

  const { data: orgs, isLoading } = useQuery({
    queryKey: ['admin-orgs', search, statusFilter],
    queryFn: async () => {
      const params: Record<string, string> = { status: statusFilter };
      if (search.trim()) params.search = search.trim();
      const res = await apiClient.get<{ organizations: AdminOrgSummary[] }>('/admin/organizations', {
        params,
      });
      return res.data.organizations;
    },
  });

  const activeId = selectedOrgId ?? orgs?.[0]?.id ?? null;

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['admin-org-detail', activeId],
    queryFn: async () => {
      const res = await apiClient.get<AdminOrgDetailResponse>(`/admin/organizations/${activeId}`);
      return res.data;
    },
    enabled: Boolean(activeId),
  });

  const refreshOrg = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-orgs'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-org-detail', activeId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  };

  const planMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>(`/admin/organizations/${activeId}/plan`, {
        plan_code: planCode,
        period_days: periodDays.trim() ? Number(periodDays) : null,
        reason: planReason.trim(),
      });
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      setPlanReason('');
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const overrideMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>(
        `/admin/organizations/${activeId}/overrides`,
        {
          feature_key: overrideKey,
          value: overrideValue,
          reason: overrideReason.trim(),
        }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      setOverrideReason('');
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const deleteOverrideMutation = useMutation({
    mutationFn: async (overrideId: number) => {
      const res = await apiClient.delete<{ message: string }>(
        `/admin/organizations/${activeId}/overrides/${overrideId}`
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const memberUpsertMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>(
        `/admin/organizations/${activeId}/members`,
        {
          email: memberEmail.trim(),
          role: memberRole,
          reason: memberReason.trim(),
        }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      setMemberEmail('');
      setMemberReason('');
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const memberRemoveMutation = useMutation({
    mutationFn: async (userId: number) => {
      const res = await apiClient.delete<{ message: string }>(
        `/admin/organizations/${activeId}/members/${userId}`,
        {
          data: { reason: govReason.trim() || 'Removed by platform support administrator' },
        }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const suspendMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>(
        `/admin/organizations/${activeId}/toggle-suspend`,
        { reason: govReason.trim() }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      setGovReason('');
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const restoreMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>(
        `/admin/organizations/${activeId}/restore`,
        { reason: govReason.trim() }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setNotice(msg);
      setGovReason('');
      refreshOrg();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const impersonateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ token: string; organization_id: number }>(
        `/admin/organizations/${activeId}/impersonate`,
        { reason: govReason.trim() }
      );
      return res.data;
    },
    onSuccess: async (payload) => {
      setError(null);
      await startImpersonation(payload.token, payload.organization_id);
      navigate('/dashboard');
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const planList =
    availablePlans.length > 0
      ? availablePlans
      : [
          { code: 'starter', name: 'Starter', monthly_price_cents: 0 },
          { code: 'growth', name: 'Growth', monthly_price_cents: 9900 },
          { code: 'pro', name: 'Pro', monthly_price_cents: 19900 },
          { code: 'managed', name: 'Managed', monthly_price_cents: 29900 },
          { code: 'custom', name: 'Custom', monthly_price_cents: 0 },
        ];

  const handlePlanSubmit = (e: FormEvent) => {
    e.preventDefault();
    planMutation.mutate();
  };

  const handleOverrideSubmit = (e: FormEvent) => {
    e.preventDefault();
    overrideMutation.mutate();
  };

  const handleMemberSubmit = (e: FormEvent) => {
    e.preventDefault();
    memberUpsertMutation.mutate();
  };

  return (
    <div className="space-y-4">
      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workspace name, slug, billing email, or ID…"
            className="w-full rounded-md border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'active' | 'suspended' | 'deleted')
          }
          className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="all">All Workspaces</option>
          <option value="active">Active Only</option>
          <option value="suspended">Suspended</option>
          <option value="deleted">Soft-Deleted (30d)</option>
        </select>
      </div>

      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Directory List */}
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:col-span-4">
          <div className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Workspaces ({orgs?.length ?? 0})
          </div>
          {isLoading ? (
            <div className="p-5 text-xs text-ink-muted">Loading workspaces…</div>
          ) : orgs && orgs.length > 0 ? (
            <ul className="max-h-[42rem] divide-y divide-line overflow-y-auto">
              {orgs.map((org) => (
                <li key={org.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      onSelectOrgId(org.id);
                    }}
                    className={`block w-full space-y-1 px-4 py-3 text-left transition-colors ${
                      activeId === org.id ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">{org.name}</span>
                      <span className="rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] font-semibold text-ink">
                        {org.plan_name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                      <span>#{org.id}</span>
                      <span>· {org.member_count} seats</span>
                      <span>· {org.active_invoices_count} active inv</span>
                      {org.deleted_at ? (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                          Deleted
                        </span>
                      ) : org.suspended_at ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Suspended
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-6 text-center text-xs text-ink-muted">No workspaces found.</div>
          )}
        </div>

        {/* Workspace Control Panel */}
        <div className="space-y-5 lg:col-span-8">
          {!activeId ? (
            <div className="rounded-xl border border-line bg-surface p-10 text-center text-xs text-ink-muted">
              <Building2 className="mx-auto h-7 w-7" />
              <p className="mt-2">Select a workspace to manage plans, overrides, members, or inspect read-only.</p>
            </div>
          ) : detailLoading || !detail ? (
            <div className="rounded-xl border border-line bg-surface p-6 text-xs text-ink-muted">
              Loading workspace telemetry…
            </div>
          ) : (
            <>
              {/* Header + Governance Actions */}
              <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-ink">{detail.organization.name}</h2>
                      <span className="font-mono text-xs text-ink-muted">
                        #{detail.organization.id} · {detail.organization.slug}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Currency: {detail.organization.default_currency} · TZ: {detail.organization.timezone}
                      {detail.organization.reply_to_email
                        ? ` · Reply-To: ${detail.organization.reply_to_email}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md border border-line bg-canvas px-2.5 py-1 font-semibold text-ink">
                      {detail.stats.customers} customers
                    </span>
                    <span className="rounded-md border border-line bg-canvas px-2.5 py-1 font-semibold text-ink">
                      {detail.stats.active_invoices} / {detail.stats.total_invoices} invoices
                    </span>
                  </div>
                </div>

                {detail.organization.deleted_at ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                    Soft-deleted on <strong>{detail.organization.deleted_at.slice(0, 10)}</strong>. Provide a reason below to restore full access immediately.
                  </div>
                ) : detail.organization.suspended_at ? (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                    Suspended on <strong>{detail.organization.suspended_at.slice(0, 10)}</strong>
                    {detail.organization.suspended_reason
                      ? ` — Reason: ${detail.organization.suspended_reason}`
                      : ''}
                  </div>
                ) : null}

                {/* Audit Reason + Inspect / Suspend / Restore */}
                <div className="space-y-2.5 border-t border-line pt-4">
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    Audit Reason (Required for Inspection, Suspension, or Restoration)
                  </label>
                  <input
                    type="text"
                    value={govReason}
                    onChange={(e) => setGovReason(e.target.value)}
                    placeholder="e.g., Ticket #TKT-2026-0004 — troubleshooting invoice aging report"
                    className="block w-full rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {!detail.organization.deleted_at ? (
                      <button
                        type="button"
                        disabled={govReason.trim().length < 3 || impersonateMutation.isPending}
                        onClick={() => impersonateMutation.mutate()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {impersonateMutation.isPending ? 'Launching…' : 'Inspect Workspace (Read-Only)'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={govReason.trim().length < 3 || restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoreMutation.isPending ? 'Restoring…' : 'Restore Soft-Deleted Workspace'}
                      </button>
                    )}

                    {!detail.organization.deleted_at ? (
                      <button
                        type="button"
                        disabled={govReason.trim().length < 3 || suspendMutation.isPending}
                        onClick={() => suspendMutation.mutate()}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        {detail.organization.suspended_at ? 'Unsuspend Workspace' : 'Suspend Workspace'}
                      </button>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* Billing Plan Comp & Entitlement Overrides */}
              <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand-600" />
                  <h3 className="text-sm font-semibold text-ink">
                    Plan &amp; Entitlement Overrides
                  </h3>
                </div>

                <div className="rounded-lg border border-line bg-canvas p-3 text-xs">
                  <div>
                    Current Plan:{' '}
                    <strong className="text-ink">
                      {detail.subscription?.plan_name ?? 'Starter'}
                    </strong>{' '}
                    ({detail.subscription?.status ?? 'active'} · provider:{' '}
                    <span className="font-mono">{detail.subscription?.provider ?? 'manual'}</span>)
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {Object.entries(detail.effective_entitlements).map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink"
                      >
                        {k}: <strong>{String(v)}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Switch / Comp Plan */}
                <form onSubmit={handlePlanSubmit} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <select
                    value={planCode}
                    onChange={(e) => setPlanCode(e.target.value)}
                    className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink sm:col-span-3"
                  >
                    {planList.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} (${(p.monthly_price_cents / 100).toFixed(0)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={periodDays}
                    onChange={(e) => setPeriodDays(e.target.value)}
                    placeholder="Days"
                    className="rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-2"
                  />
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={planReason}
                    onChange={(e) => setPlanReason(e.target.value)}
                    placeholder="Reason for plan change / comp"
                    className="rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-4"
                  />
                  <button
                    type="submit"
                    disabled={planMutation.isPending}
                    className="rounded-md bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:col-span-3"
                  >
                    {planMutation.isPending ? 'Applying…' : 'Apply Plan'}
                  </button>
                </form>

                {/* Active Overrides List */}
                {detail.overrides.length > 0 ? (
                  <ul className="divide-y divide-line rounded-lg border border-line text-xs">
                    {detail.overrides.map((ov) => (
                      <li key={ov.id} className="flex items-center justify-between gap-2 px-3.5 py-2">
                        <div>
                          <span className="font-mono font-semibold text-ink">
                            {ov.feature_key} = {String(ov.value)}
                          </span>
                          {ov.reason ? (
                            <span className="ml-2 text-ink-muted">({ov.reason})</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteOverrideMutation.mutate(ov.id)}
                          className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                          title="Remove override"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {/* Add Entitlement Override */}
                <form
                  onSubmit={handleOverrideSubmit}
                  className="grid grid-cols-1 gap-2.5 border-t border-line pt-3 sm:grid-cols-12"
                >
                  <select
                    value={overrideKey}
                    onChange={(e) => {
                      setOverrideKey(e.target.value);
                      const def = OVERRIDE_KEYS.find((k) => k.key === e.target.value);
                      setOverrideValue(def?.isBool ? 'true' : '500');
                    }}
                    className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-medium text-ink sm:col-span-4"
                  >
                    {OVERRIDE_KEYS.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={overrideValue}
                    onChange={(e) => setOverrideValue(e.target.value)}
                    placeholder="Value"
                    className="font-mono rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-2"
                  />
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Override reason"
                    className="rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-4"
                  />
                  <button
                    type="submit"
                    disabled={overrideMutation.isPending}
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-line bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-100 sm:col-span-2"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Override
                  </button>
                </form>
              </section>

              {/* Membership Rescue */}
              <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-brand-600" />
                  <h3 className="text-sm font-semibold text-ink">
                    Workspace Members ({detail.members.length}) &amp; Access Rescue
                  </h3>
                </div>

                <ul className="divide-y divide-line rounded-lg border border-line text-xs">
                  {detail.members.map((m) => (
                    <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <div>
                        <span className="font-semibold text-ink">{m.name ?? 'User'}</span>{' '}
                        <span className="text-ink-muted">({m.email})</span>
                        <span className="ml-2 rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] font-semibold capitalize text-ink">
                          {m.role.replace('_', ' ')}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={memberRemoveMutation.isPending}
                        onClick={() => memberRemoveMutation.mutate(m.user_id)}
                        className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>

                <form
                  onSubmit={handleMemberSubmit}
                  className="grid grid-cols-1 gap-2.5 border-t border-line pt-3 sm:grid-cols-12"
                >
                  <input
                    type="email"
                    required
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="Existing user email"
                    className="rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-4"
                  />
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as OrganizationRole)}
                    className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink sm:col-span-2"
                  >
                    <option value="owner">Owner</option>
                    <option value="admin">Admin</option>
                    <option value="finance">Finance</option>
                    <option value="read_only">Read-Only</option>
                  </select>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={memberReason}
                    onChange={(e) => setMemberReason(e.target.value)}
                    placeholder="Reason (e.g., owner lockout recovery)"
                    className="rounded-md border border-line px-2.5 py-2 text-xs text-ink sm:col-span-4"
                  />
                  <button
                    type="submit"
                    disabled={memberUpsertMutation.isPending}
                    className="rounded-md bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700 sm:col-span-2"
                  >
                    Assign
                  </button>
                </form>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}