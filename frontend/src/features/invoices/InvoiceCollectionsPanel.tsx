import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarClock, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  DisputeItem,
  DisputeReason,
  InvoiceItem,
  PaymentPromiseItem,
  PaymentPromiseStatus,
} from '../../types/api';
import { formatDisputeReason, formatMoney, todayIsoDate } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

interface InvoiceCollectionsPanelProps {
  invoice: InvoiceItem;
  onChanged: () => void;
}

export function InvoiceCollectionsPanel({ invoice, onChanged }: InvoiceCollectionsPanelProps) {
  const { activeOrganization } = useAuth();
  const canLogPromises = useCan('collections.approve');
  const canManageDisputes = useCan('disputes.manage');
  const canWriteInvoices = useCan('invoices.write');
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'none' | 'promise' | 'dispute' | 'resolve_dispute'>('none');
  const [error, setError] = useState<string | null>(null);

  // Promise form
  const [promisedAmount, setPromisedAmount] = useState(invoice.outstanding_amount);
  const [promisedDate, setPromisedDate] = useState(todayIsoDate);
  const [promiseNotes, setPromiseNotes] = useState('');

  // Dispute form
  const [reasonCode, setReasonCode] = useState<DisputeReason>('missing_po');
  const [disputeSummary, setDisputeSummary] = useState('');
  const [resolutionStatus, setResolutionStatus] = useState<'resolved' | 'dismissed'>('resolved');
  const [resolutionNotes, setResolutionNotes] = useState('');

  const { data: promises } = useQuery({
    queryKey: ['invoice-promises', activeOrganization?.id, invoice.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PaymentPromiseItem[] }>('/promises', {
        params: { invoice_id: invoice.id },
      });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: disputes } = useQuery({
    queryKey: ['invoice-disputes', activeOrganization?.id, invoice.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: DisputeItem[] }>('/disputes', {
        params: { invoice_id: invoice.id },
      });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const activePromise = promises?.find((p) => p.status === 'active') ?? null;
  const activeDispute = disputes?.find((d) => d.status === 'open' || d.status === 'under_review') ?? null;
  const isCollectible =
    !['draft', 'paid', 'cancelled', 'written_off'].includes(invoice.status) &&
    Number(invoice.outstanding_amount) > 0;

  const refresh = () => {
    setError(null);
    setMode('none');
    queryClient.invalidateQueries({ queryKey: ['invoice-promises', activeOrganization?.id, invoice.id] });
    queryClient.invalidateQueries({ queryKey: ['invoice-disputes', activeOrganization?.id, invoice.id] });
    onChanged();
  };

  const createPromiseMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/invoices/${invoice.id}/promises`, {
        promised_amount: promisedAmount,
        promised_date: promisedDate,
        notes: promiseNotes.trim() || null,
      });
    },
    onSuccess: () => {
      setPromiseNotes('');
      refresh();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const updatePromiseMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: Exclude<PaymentPromiseStatus, 'active'> }) => {
      await apiClient.patch(`/promises/${id}`, { status });
    },
    onSuccess: refresh,
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const openDisputeMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/invoices/${invoice.id}/disputes`, {
        reason_code: reasonCode,
        summary: disputeSummary.trim(),
      });
    },
    onSuccess: () => {
      setDisputeSummary('');
      refresh();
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
      setResolutionNotes('');
      refresh();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  // Fallback for sample/legacy disputed invoices that have no backing Dispute row
  const clearSampleDisputeMutation = useMutation({
    mutationFn: async () => {
      await apiClient.patch(`/invoices/${invoice.id}`, { status: 'open' });
    },
    onSuccess: refresh,
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handlePromiseSubmit = (e: FormEvent) => {
    e.preventDefault();
    createPromiseMutation.mutate();
  };

  const handleDisputeSubmit = (e: FormEvent) => {
    e.preventDefault();
    openDisputeMutation.mutate();
  };

  const handleResolveSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activeDispute) return;
    resolveDisputeMutation.mutate(activeDispute.id);
  };

  return (
    <div className="space-y-3 rounded-lg border border-line bg-canvas/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Collections Guardrails (Promises &amp; Disputes)
        </h3>

        {isCollectible ? (
          <div className="flex flex-wrap gap-2">
            {canLogPromises && !activePromise && invoice.status !== 'disputed' ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setPromisedAmount(invoice.outstanding_amount);
                  setMode(mode === 'promise' ? 'none' : 'promise');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-slate-50"
              >
                <CalendarClock className="h-3.5 w-3.5 text-brand-600" />
                Log Promise
              </button>
            ) : null}

            {canManageDisputes && !activeDispute && invoice.status !== 'disputed' ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode(mode === 'dispute' ? 'none' : 'dispute');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Open Dispute
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Active Promise Banner */}
      {activePromise ? (
        <div className="flex flex-col gap-2 rounded-md border border-blue-200 bg-blue-50/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-semibold text-blue-900">
              Active Promise: {formatMoney(activePromise.promised_amount, activePromise.currency)} by{' '}
              <span className="font-financial">{activePromise.promised_date}</span>
            </div>
            <div className="text-blue-800">
              Reminders paused until promised date passes.{activePromise.notes ? ` Note: ${activePromise.notes}` : ''}
            </div>
          </div>
          {canLogPromises ? (
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={updatePromiseMutation.isPending}
                onClick={() => updatePromiseMutation.mutate({ id: activePromise.id, status: 'kept' })}
                className="rounded border border-emerald-300 bg-white px-2 py-1 font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Kept
              </button>
              <button
                type="button"
                disabled={updatePromiseMutation.isPending}
                onClick={() => updatePromiseMutation.mutate({ id: activePromise.id, status: 'broken' })}
                className="rounded border border-red-300 bg-white px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
              >
                Broken
              </button>
              <button
                type="button"
                disabled={updatePromiseMutation.isPending}
                onClick={() => updatePromiseMutation.mutate({ id: activePromise.id, status: 'cancelled' })}
                className="rounded border border-line bg-white px-2 py-1 font-semibold text-ink-muted"
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Active Dispute Banner */}
      {activeDispute ? (
        <div className="space-y-2.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-semibold text-amber-950">
                Active Dispute · {formatDisputeReason(activeDispute.reason_code)}
              </div>
              <p className="mt-0.5 text-amber-900">{activeDispute.summary}</p>
            </div>
            {canManageDisputes ? (
              <button
                type="button"
                onClick={() => setMode(mode === 'resolve_dispute' ? 'none' : 'resolve_dispute')}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Close Dispute
              </button>
            ) : null}
          </div>

          {mode === 'resolve_dispute' ? (
            <form onSubmit={handleResolveSubmit} className="space-y-2 border-t border-amber-200 pt-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={resolutionStatus}
                  onChange={(e) => setResolutionStatus(e.target.value as 'resolved' | 'dismissed')}
                  className="rounded border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink"
                >
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Mandatory resolution notes"
                  className="rounded border border-line bg-white px-2.5 py-1.5 text-xs text-ink sm:col-span-2"
                />
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode('none')}
                  className="rounded border border-line bg-white px-2.5 py-1 font-semibold text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolveDisputeMutation.isPending}
                  className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                >
                  Confirm &amp; Resume
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : invoice.status === 'disputed' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <span>Invoice is flagged as disputed (collections frozen).</span>
          {canWriteInvoices ? (
            <button
              type="button"
              disabled={clearSampleDisputeMutation.isPending}
              onClick={() => clearSampleDisputeMutation.mutate()}
              className="rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-800 hover:bg-emerald-50"
            >
              Clear Disputed Status
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Inline Create Promise Form */}
      {mode === 'promise' ? (
        <form onSubmit={handlePromiseSubmit} className="space-y-2.5 rounded-md border border-line bg-surface p-3 text-xs">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={invoice.outstanding_amount}
              required
              value={promisedAmount}
              onChange={(e) => setPromisedAmount(e.target.value)}
              placeholder="Promised amount"
              className="font-financial rounded border border-line px-2.5 py-1.5 text-ink"
            />
            <input
              type="date"
              required
              value={promisedDate}
              onChange={(e) => setPromisedDate(e.target.value)}
              className="font-financial rounded border border-line px-2.5 py-1.5 text-ink"
            />
          </div>
          <input
            type="text"
            value={promiseNotes}
            onChange={(e) => setPromiseNotes(e.target.value)}
            placeholder="Optional note (e.g., confirmed wire date)"
            className="w-full rounded border border-line px-2.5 py-1.5 text-ink"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setMode('none')}
              className="rounded border border-line px-2.5 py-1 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createPromiseMutation.isPending}
              className="rounded bg-brand-600 px-3 py-1 font-semibold text-white hover:bg-brand-700"
            >
              Save Promise
            </button>
          </div>
        </form>
      ) : null}

      {/* Inline Open Dispute Form */}
      {mode === 'dispute' ? (
        <form onSubmit={handleDisputeSubmit} className="space-y-2.5 rounded-md border border-amber-200 bg-surface p-3 text-xs">
          <select
            value={reasonCode}
            onChange={(e) => setReasonCode(e.target.value as DisputeReason)}
            className="w-full rounded border border-line bg-surface px-2.5 py-1.5 font-medium text-ink"
          >
            <option value="missing_po">Missing PO / Approval</option>
            <option value="pricing_mismatch">Pricing / Rate Mismatch</option>
            <option value="service_quality">Deliverable / Scope Question</option>
            <option value="already_paid">Client Claims Already Paid</option>
            <option value="other">Other Billing Issue</option>
          </select>
          <textarea
            rows={2}
            required
            minLength={5}
            value={disputeSummary}
            onChange={(e) => setDisputeSummary(e.target.value)}
            placeholder="Reason summary (min 5 chars) — freezes all reminders immediately"
            className="w-full rounded border border-line px-2.5 py-1.5 text-ink"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setMode('none')}
              className="rounded border border-line px-2.5 py-1 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={openDisputeMutation.isPending}
              className="rounded bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
            >
              Open Dispute
            </button>
          </div>
        </form>
      ) : null}

      {!activePromise && !activeDispute && invoice.status !== 'disputed' && mode === 'none' ? (
        <p className="text-xs text-ink-muted">
          No active promise or dispute on this invoice. Eligible for scheduled cadence follow-ups.
        </p>
      ) : null}
    </div>
  );
}