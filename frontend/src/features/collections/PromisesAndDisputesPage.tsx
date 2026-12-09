import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  DisputeItem,
  DisputeReason,
  DisputeStatus,
  InvoiceItem,
  PaymentPromiseItem,
  PaymentPromiseStatus,
} from '../../types/api';
import { formatDisputeReason, formatMoney, todayIsoDate } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

const PROMISE_STYLES: Record<PaymentPromiseStatus, string> = {
  active: 'bg-blue-50 text-blue-700 border-blue-200',
  kept: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  broken: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

const DISPUTE_STYLES: Record<DisputeStatus, string> = {
  open: 'bg-amber-50 text-amber-800 border-amber-200',
  under_review: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  dismissed: 'bg-slate-100 text-slate-600 border-slate-200',
};

const DISPUTE_REASONS: { value: DisputeReason; label: string }[] = [
  { value: 'missing_po', label: 'Missing PO / Approval' },
  { value: 'pricing_mismatch', label: 'Pricing / Rate Mismatch' },
  { value: 'service_quality', label: 'Deliverable / Scope Question' },
  { value: 'already_paid', label: 'Client Claims Already Paid' },
  { value: 'other', label: 'Other Billing Issue' },
];

export function PromisesAndDisputesPage() {
  const { activeOrganization } = useAuth();
  const canLogPromises = useCan('collections.approve');
  const canManageDisputes = useCan('disputes.manage');
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'promises' | 'disputes'>('promises');
  const [promiseFilter, setPromiseFilter] = useState<'' | PaymentPromiseStatus>('');
  const [disputeFilter, setDisputeFilter] = useState<'' | DisputeStatus>('');
  const [error, setError] = useState<string | null>(null);

  // Create Promise Modal
  const [showPromiseModal, setShowPromiseModal] = useState(false);
  const [promiseInvoiceId, setPromiseInvoiceId] = useState('');
  const [promisedAmount, setPromisedAmount] = useState('');
  const [promisedDate, setPromisedDate] = useState(todayIsoDate);
  const [promiseNotes, setPromiseNotes] = useState('');

  // Create Dispute Modal
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeInvoiceId, setDisputeInvoiceId] = useState('');
  const [reasonCode, setReasonCode] = useState<DisputeReason>('missing_po');
  const [disputeSummary, setDisputeSummary] = useState('');

  // Inline dispute resolution panel
  const [resolvingDisputeId, setResolvingDisputeId] = useState<number | null>(null);
  const [resolutionStatus, setResolutionStatus] = useState<'resolved' | 'dismissed'>('resolved');
  const [resolutionNotes, setResolutionNotes] = useState('');

  const { data: promises, isLoading: promisesLoading } = useQuery({
    queryKey: ['promises', activeOrganization?.id, promiseFilter],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (promiseFilter) params.status = promiseFilter;
      const res = await apiClient.get<{ data: PaymentPromiseItem[] }>('/promises', { params });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: disputes, isLoading: disputesLoading } = useQuery({
    queryKey: ['disputes', activeOrganization?.id, disputeFilter],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (disputeFilter) params.status = disputeFilter;
      const res = await apiClient.get<{ data: DisputeItem[] }>('/disputes', { params });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: collectibleInvoices } = useQuery({
    queryKey: ['invoices-collectible-select', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: InvoiceItem[] }>('/invoices', {
        params: { per_page: 100 },
      });
      return res.data.data.filter(
        (inv) =>
          ['open', 'partially_paid', 'overdue'].includes(inv.status) &&
          Number(inv.outstanding_amount) > 0
      );
    },
    enabled: Boolean(activeOrganization && (showPromiseModal || showDisputeModal)),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['promises'] });
    queryClient.invalidateQueries({ queryKey: ['disputes'] });
    queryClient.invalidateQueries({ queryKey: ['invoice-promises'] });
    queryClient.invalidateQueries({ queryKey: ['invoice-disputes'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    queryClient.invalidateQueries({ queryKey: ['invoice-detail'] });
    queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const createPromiseMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/invoices/${promiseInvoiceId}/promises`, {
        promised_amount: promisedAmount,
        promised_date: promisedDate,
        notes: promiseNotes.trim() || null,
      });
    },
    onSuccess: () => {
      setError(null);
      setShowPromiseModal(false);
      setPromiseInvoiceId('');
      setPromisedAmount('');
      setPromiseNotes('');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const updatePromiseMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: 'kept' | 'broken' | 'cancelled' }) => {
      await apiClient.patch(`/promises/${id}`, { status });
    },
    onSuccess: () => {
      setError(null);
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const createDisputeMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/invoices/${disputeInvoiceId}/disputes`, {
        reason_code: reasonCode,
        summary: disputeSummary.trim(),
      });
    },
    onSuccess: () => {
      setError(null);
      setShowDisputeModal(false);
      setDisputeInvoiceId('');
      setDisputeSummary('');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const resolveDisputeMutation = useMutation({
    mutationFn: async (disputeId: number) => {
      await apiClient.post(`/disputes/${disputeId}/resolve`, {
        status: resolutionStatus,
        resolution_notes: resolutionNotes.trim(),
      });
    },
    onSuccess: () => {
      setError(null);
      setResolvingDisputeId(null);
      setResolutionNotes('');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleSelectPromiseInvoice = (id: string) => {
    setPromiseInvoiceId(id);
    const matched = collectibleInvoices?.find((inv) => String(inv.id) === id);
    if (matched) {
      setPromisedAmount(matched.outstanding_amount);
    }
  };

  const handlePromiseSubmit = (e: FormEvent) => {
    e.preventDefault();
    createPromiseMutation.mutate();
  };

  const handleDisputeSubmit = (e: FormEvent) => {
    e.preventDefault();
    createDisputeMutation.mutate();
  };

  const handleResolveSubmit = (e: FormEvent, disputeId: number) => {
    e.preventDefault();
    resolveDisputeMutation.mutate(disputeId);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Promises &amp; Disputes
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Track payment commitments and isolate disputed invoices from automated collection outreach.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canLogPromises ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowPromiseModal(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Promise
            </button>
          ) : null}
          {canManageDisputes ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowDisputeModal(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Open Dispute
            </button>
          ) : null}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('promises')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === 'promises'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <CalendarClock className="h-4 w-4" />
            Payment Promises
            <span className="font-financial rounded-full bg-canvas px-2 py-0.5 text-xs text-ink">
              {promises?.length ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('disputes')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === 'disputes'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            Disputes
            <span className="font-financial rounded-full bg-canvas px-2 py-0.5 text-xs text-ink">
              {disputes?.length ?? 0}
            </span>
          </button>
        </div>

        <div className="pb-2">
          {activeTab === 'promises' ? (
            <select
              value={promiseFilter}
              onChange={(e) => setPromiseFilter(e.target.value as '' | PaymentPromiseStatus)}
              className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
            >
              <option value="">All promise statuses</option>
              <option value="active">Active</option>
              <option value="broken">Broken</option>
              <option value="kept">Kept</option>
              <option value="cancelled">Cancelled</option>
            </select>
          ) : (
            <select
              value={disputeFilter}
              onChange={(e) => setDisputeFilter(e.target.value as '' | DisputeStatus)}
              className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
            >
              <option value="">All dispute statuses</option>
              <option value="open">Open</option>
              <option value="under_review">Under Review</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>
          )}
        </div>
      </div>

      {error && !showPromiseModal && !showDisputeModal ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* PROMISES PANEL */}
      {activeTab === 'promises' ? (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
          {promisesLoading ? (
            <div className="p-6 text-sm text-ink-muted">Loading payment promises…</div>
          ) : promises && promises.length > 0 ? (
            <ul className="divide-y divide-line">
              {promises.map((p) => (
                <li key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-financial text-xs font-semibold text-brand-700">
                        {p.invoice_number ?? `Invoice #${p.invoice_id}`}
                      </span>
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${PROMISE_STYLES[p.status]}`}>
                        {p.status}
                      </span>
                      {p.status === 'broken' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Collections resumed
                        </span>
                      ) : null}
                    </div>
                    <div className="text-sm font-semibold text-ink">{p.customer_name}</div>
                    <div className="text-xs text-ink-muted">
                      Promised by <span className="font-financial font-semibold text-ink">{p.promised_date}</span> · Recorded by {p.recorded_by}
                    </div>
                    {p.notes ? <p className="text-xs text-ink">{p.notes}</p> : null}
                  </div>

                  <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                    <div className="font-financial text-base font-semibold text-ink">
                      {formatMoney(p.promised_amount, p.currency)}
                    </div>
                    {canLogPromises && p.status === 'active' ? (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={updatePromiseMutation.isPending}
                          onClick={() => updatePromiseMutation.mutate({ id: p.id, status: 'kept' })}
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Kept
                        </button>
                        <button
                          type="button"
                          disabled={updatePromiseMutation.isPending}
                          onClick={() => updatePromiseMutation.mutate({ id: p.id, status: 'broken' })}
                          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          Broken
                        </button>
                        <button
                          type="button"
                          disabled={updatePromiseMutation.isPending}
                          onClick={() => updatePromiseMutation.mutate({ id: p.id, status: 'cancelled' })}
                          className="rounded border border-line px-2.5 py-1 text-xs font-semibold text-ink-muted hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-8 text-center text-sm text-ink-muted">
              No payment promises recorded yet. Logging a promise automatically pauses collection reminders until the promised date passes.
            </div>
          )}
        </div>
      ) : null}

      {/* DISPUTES PANEL */}
      {activeTab === 'disputes' ? (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
          {disputesLoading ? (
            <div className="p-6 text-sm text-ink-muted">Loading disputes…</div>
          ) : disputes && disputes.length > 0 ? (
            <ul className="divide-y divide-line">
              {disputes.map((d) => {
                const isActive = d.status === 'open' || d.status === 'under_review';
                return (
                  <li key={d.id} className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-financial text-xs font-semibold text-brand-700">
                            {d.invoice_number ?? `Invoice #${d.invoice_id}`}
                          </span>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${DISPUTE_STYLES[d.status]}`}>
                            {d.status.replace('_', ' ')}
                          </span>
                          <span className="rounded bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                            {formatDisputeReason(d.reason_code)}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-ink">{d.customer_name}</div>
                        <p className="text-xs leading-relaxed text-ink">{d.summary}</p>
                        <div className="text-[11px] text-ink-muted">
                          Opened by {d.opened_by}
                          {d.resolved_by ? ` · Closed by ${d.resolved_by}` : ''}
                        </div>
                        {d.resolution_notes ? (
                          <div className="rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-950">
                            <strong>Resolution:</strong> {d.resolution_notes}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                        <div className="font-financial text-base font-semibold text-ink">
                          {formatMoney(d.outstanding_amount, d.currency)}
                        </div>
                        {canManageDisputes && isActive ? (
                          <button
                            type="button"
                            onClick={() => {
                              setResolvingDisputeId(d.id);
                              setResolutionStatus('resolved');
                              setResolutionNotes('');
                            }}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Close Dispute
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {resolvingDisputeId === d.id ? (
                      <form
                        onSubmit={(e) => handleResolveSubmit(e, d.id)}
                        className="space-y-3 rounded-lg border border-line bg-canvas p-3.5"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <select
                            value={resolutionStatus}
                            onChange={(e) => setResolutionStatus(e.target.value as 'resolved' | 'dismissed')}
                            className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
                          >
                            <option value="resolved">Mark Resolved (Resume Aging)</option>
                            <option value="dismissed">Dismiss Dispute (Resume Aging)</option>
                          </select>
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={resolutionNotes}
                            onChange={(e) => setResolutionNotes(e.target.value)}
                            placeholder="Resolution notes (e.g., Re-sent PDF with PO #4421)"
                            className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none sm:col-span-2"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setResolvingDisputeId(null)}
                            className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={resolveDisputeMutation.isPending}
                            className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                          >
                            {resolveDisputeMutation.isPending ? 'Closing…' : 'Confirm & Resume Invoice'}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-8 text-center text-sm text-ink-muted">
              No disputes recorded. Opening a dispute freezes all automated collection reminders on that invoice immediately.
            </div>
          )}
        </div>
      ) : null}

      {/* Log Promise Modal */}
      {showPromiseModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Log Payment Promise</h2>
              <button
                type="button"
                onClick={() => setShowPromiseModal(false)}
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

            <form onSubmit={handlePromiseSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Invoice *
                </label>
                <select
                  required
                  value={promiseInvoiceId}
                  onChange={(e) => handleSelectPromiseInvoice(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                >
                  <option value="">Select open/overdue invoice…</option>
                  {(collectibleInvoices ?? []).map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — {inv.customer?.company_name} ({formatMoney(inv.outstanding_amount, inv.currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Promised Amount *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={promisedAmount}
                    onChange={(e) => setPromisedAmount(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Promised Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={promisedDate}
                    onChange={(e) => setPromisedDate(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Commitment Notes
                </label>
                <textarea
                  rows={2}
                  value={promiseNotes}
                  onChange={(e) => setPromiseNotes(e.target.value)}
                  placeholder="e.g., AP confirmed wire batch runs Thursday morning"
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPromiseModal(false)}
                  className="min-h-10 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createPromiseMutation.isPending}
                  className="min-h-10 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {createPromiseMutation.isPending ? 'Saving…' : 'Save Promise'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Open Dispute Modal */}
      {showDisputeModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Open Invoice Dispute</h2>
              <button
                type="button"
                onClick={() => setShowDisputeModal(false)}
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

            <form onSubmit={handleDisputeSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Invoice *
                </label>
                <select
                  required
                  value={disputeInvoiceId}
                  onChange={(e) => setDisputeInvoiceId(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                >
                  <option value="">Select collectible invoice…</option>
                  {(collectibleInvoices ?? []).map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — {inv.customer?.company_name} ({formatMoney(inv.outstanding_amount, inv.currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Dispute Reason *
                </label>
                <select
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as DisputeReason)}
                  className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                >
                  {DISPUTE_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Summary (Min 5 chars) *
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={disputeSummary}
                  onChange={(e) => setDisputeSummary(e.target.value)}
                  placeholder="Describe the billing issue so collections stay paused until resolved."
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDisputeModal(false)}
                  className="min-h-10 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createDisputeMutation.isPending}
                  className="min-h-10 rounded-md bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {createDisputeMutation.isPending ? 'Opening…' : 'Flag & Freeze Collections'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}