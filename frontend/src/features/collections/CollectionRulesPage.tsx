import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { CollectionRuleItem, CollectionTone } from '../../types/api';
import { formatOffsetLabel } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

const TONE_OPTIONS: { value: CollectionTone; label: string; badge: string }[] = [
  { value: 'friendly', label: 'Friendly', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'professional', label: 'Professional', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'firm', label: 'Firm', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'escalation', label: 'Escalation', badge: 'bg-red-50 text-red-700 border-red-200' },
];

export function CollectionRulesPage() {
  const { activeOrganization } = useAuth();
  const canWriteRules = useCan('collections.rules.write');
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<CollectionRuleItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modal form state
  const [name, setName] = useState('');
  const [offsetDays, setOffsetDays] = useState('3');
  const [tone, setTone] = useState<CollectionTone>('professional');
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const { data: rules, isLoading } = useQuery({
    queryKey: ['collection-rules', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: CollectionRuleItem[] }>('/collections/rules');
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const invalidateRules = () => {
    queryClient.invalidateQueries({ queryKey: ['collection-rules'] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        trigger_days_offset: Number(offsetDays),
        tone,
        requires_approval: requiresApproval,
        is_active: isActive,
      };

      if (editingRule) {
        await apiClient.patch(`/collections/rules/${editingRule.id}`, payload);
      } else {
        await apiClient.post('/collections/rules', payload);
      }
    },
    onSuccess: () => {
      setError(null);
      setModalOpen(false);
      setEditingRule(null);
      invalidateRules();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (rule: CollectionRuleItem) => {
      await apiClient.patch(`/collections/rules/${rule.id}`, { is_active: !rule.is_active });
    },
    onSuccess: () => {
      setError(null);
      invalidateRules();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (ruleId: number) => {
      await apiClient.delete(`/collections/rules/${ruleId}`);
    },
    onSuccess: () => {
      setError(null);
      setConfirmDeleteId(null);
      invalidateRules();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const openCreateModal = () => {
    setError(null);
    setEditingRule(null);
    setName('');
    setOffsetDays('21');
    setTone('firm');
    setRequiresApproval(true);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (rule: CollectionRuleItem) => {
    setError(null);
    setEditingRule(rule);
    setName(rule.name);
    setOffsetDays(String(rule.trigger_days_offset));
    setTone(rule.tone);
    setRequiresApproval(rule.requires_approval);
    setIsActive(rule.is_active);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  const toneBadge = (t: CollectionTone) =>
    TONE_OPTIONS.find((opt) => opt.value === t) ?? TONE_OPTIONS[1];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Collection Cadence Policy
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Define follow-up timing relative to invoice due dates and tone progression for your workspace.
          </p>
        </div>

        {canWriteRules ? (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Add Cadence Stage
          </button>
        ) : null}
      </div>

      {/* Deterministic Guardrail Callout */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
        <div className="space-y-1">
          <div className="font-semibold">Stage-Accurate Scheduling &amp; Automatic Suppression</div>
          <p className="leading-relaxed text-emerald-900">
            For backdated or imported overdue invoices, RemitWard queues only the single highest matching active stage rather than flooding your inbox with older reminders. Tasks are automatically suppressed the moment an invoice is paid, disputed, paused, or covered by an active payment promise.
          </p>
        </div>
      </div>

      {error && !modalOpen ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Rules List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading cadence rules…</div>
        ) : rules && rules.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {rules.map((rule) => {
                const badge = toneBadge(rule.tone);
                return (
                  <div key={rule.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-financial text-xs font-semibold text-brand-700">
                          {formatOffsetLabel(rule.trigger_days_offset)}
                        </div>
                        <div className="text-sm font-semibold text-ink">{rule.name}</div>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.badge}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className={rule.is_active ? 'font-medium text-emerald-700' : 'text-ink-muted'}>
                        {rule.is_active ? 'Active' : 'Disabled'} · {rule.requires_approval ? 'Approval required' : 'Auto-eligible'}
                      </span>

                      {canWriteRules ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={toggleActiveMutation.isPending}
                            onClick={() => toggleActiveMutation.mutate(rule)}
                            className="rounded border border-line px-2.5 py-1 font-semibold text-ink hover:bg-slate-50"
                          >
                            {rule.is_active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(rule)}
                            className="rounded border border-line px-2.5 py-1 font-semibold text-ink hover:bg-slate-50"
                          >
                            Edit
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-3">Trigger Timing</th>
                    <th className="px-5 py-3">Stage Name</th>
                    <th className="px-5 py-3">Tone</th>
                    <th className="px-5 py-3">Guardrail</th>
                    <th className="px-5 py-3">Status</th>
                    {canWriteRules ? <th className="px-5 py-3 text-right">Actions</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rules.map((rule) => {
                    const badge = toneBadge(rule.tone);
                    return (
                      <tr key={rule.id} className={!rule.is_active ? 'bg-slate-50/60 opacity-75' : ''}>
                        <td className="whitespace-nowrap px-5 py-3.5 font-financial text-xs font-semibold text-ink">
                          {formatOffsetLabel(rule.trigger_days_offset)}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-ink">{rule.name}</td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.badge}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-muted">
                          {rule.requires_approval ? 'Human approval' : 'Direct dispatch'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          {canWriteRules ? (
                            <button
                              type="button"
                              disabled={toggleActiveMutation.isPending}
                              onClick={() => toggleActiveMutation.mutate(rule)}
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                                rule.is_active
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {rule.is_active ? 'Active' : 'Disabled'}
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-ink-muted">
                              {rule.is_active ? 'Active' : 'Disabled'}
                            </span>
                          )}
                        </td>
                        {canWriteRules ? (
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            {confirmDeleteId === rule.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deleteMutation.isPending}
                                  onClick={() => deleteMutation.mutate(rule.id)}
                                  className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded border border-line px-2.5 py-1 text-xs font-semibold text-ink"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(rule)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100 hover:text-ink"
                                  aria-label={`Edit ${rule.name}`}
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(rule.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-red-50 hover:text-red-700"
                                  aria-label={`Delete ${rule.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-sm text-ink-muted">
            No collection rules configured yet.
          </div>
        )}
      </div>

      {/* Create / Edit Rule Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">
                {editingRule ? 'Edit Cadence Stage' : 'Add Cadence Stage'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error ? (
              <div className="mt-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Stage Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., 30-day Executive Escalation"
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Days From Due Date *
                  </label>
                  <input
                    type="number"
                    required
                    min={-60}
                    max={365}
                    value={offsetDays}
                    onChange={(e) => setOffsetDays(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Preview: {formatOffsetLabel(Number(offsetDays) || 0)}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Message Tone *
                  </label>
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value as CollectionTone)}
                    className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  >
                    {TONE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2 pt-1 text-xs text-ink">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={requiresApproval}
                    onChange={(e) => setRequiresApproval(e.target.checked)}
                    className="rounded border-line"
                  />
                  Require human approval before sending (Recommended)
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded border-line"
                  />
                  Stage active in daily scheduler
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-10 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="min-h-10 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {saveMutation.isPending ? 'Saving…' : editingRule ? 'Save Changes' : 'Create Stage'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}