import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  RotateCcw,
  Search,
  Upload,
  X,
  Download,
  Paperclip,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { StatusBadge } from '../../components/finance/StatusBadge';
import type {
  CustomerListItem,
  InvoiceItem,
  InvoiceShowResponse,
  InvoiceStatus,
  PaginationMeta,
  EntitlementsResponse,
} from '../../types/api';
import { formatMoney, todayIsoDate } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';
import { InvoiceCollectionsPanel } from './InvoiceCollectionsPanel';
import { InvoiceCommunicationsPanel } from './InvoiceCommunicationsPanel';

interface InvoiceListResponse {
  data: InvoiceItem[];
  meta: PaginationMeta;
}

interface CustomerListResponse {
  data: CustomerListItem[];
}

const STATUS_OPTIONS: { value: '' | InvoiceStatus; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'open', label: 'Open' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'paid', label: 'Paid' },
  { value: 'draft', label: 'Draft' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'written_off', label: 'Written Off' },
];

export function InvoicesPage() {
  const { activeOrganization } = useAuth();
  const canWriteInvoices = useCan('invoices.write');
  const canRecordPayments = useCan('payments.record');
  const canReversePayments = useCan('payments.reverse');
  const queryClient = useQueryClient();
  const canImportInvoices = useCan('invoices.import');

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'urgent' | 'largest_balance' | 'most_recent' | 'invoice_number'>('urgent');
  const [quickFilter, setQuickFilter] = useState<'' | 'overdue' | 'disputed' | 'promised' | 'paused'>('');
  const [statusFilter, setStatusFilter] = useState<'' | InvoiceStatus>('');
  const [page, setPage] = useState(1);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create invoice form
  const [customerId, setCustomerId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [issueDate, setIssueDate] = useState(todayIsoDate);
  const [dueDate, setDueDate] = useState(todayIsoDate);
  const [totalAmount, setTotalAmount] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [description, setDescription] = useState('');
  const [asDraft, setAsDraft] = useState(false);

  // Record payment form
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payReceiptFile, setPayReceiptFile] = useState<File | null>(null);
  const [receiptInputKey, setReceiptInputKey] = useState(0);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<number | null>(null);

  // Reversal state
  const [reversingPaymentId, setReversingPaymentId] = useState<number | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  

  const { data, isLoading } = useQuery({
    queryKey: ['invoices', activeOrganization?.id, search, statusFilter, page, sort, quickFilter],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, per_page: 20 };
      params.sort = sort;
      if (quickFilter) params.quick_filter = quickFilter;
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;

      const res = await apiClient.get<InvoiceListResponse>('/invoices', { params });
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: customerOptions } = useQuery({
    queryKey: ['customers-dropdown', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<CustomerListResponse>('/customers', {
        params: { per_page: 100 },
      });
      return res.data.data;
    },
    enabled: Boolean(activeOrganization && showCreateModal),
  });

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['invoice-detail', activeOrganization?.id, selectedInvoiceId],
    queryFn: async () => {
      const res = await apiClient.get<InvoiceShowResponse>(`/invoices/${selectedInvoiceId}`);
      return res.data;
    },
    enabled: Boolean(activeOrganization && selectedInvoiceId),
  });

  const { data: billingInfo } = useQuery({
  queryKey: ['billing-entitlements', activeOrganization?.id],
  queryFn: async () => {
    const res = await apiClient.get<EntitlementsResponse>('/billing/entitlements');
    return res.data;
  },
  enabled: Boolean(activeOrganization),
});

  const atInvoiceQuota =
    billingInfo?.usage !== undefined &&
    billingInfo.usage.active_invoices_used >= billingInfo.usage.max_active_invoices;

  const invalidateFinance = () => {
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    queryClient.invalidateQueries({ queryKey: ['invoice-detail'] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['promises'] });
    queryClient.invalidateQueries({ queryKey: ['disputes'] });
    queryClient.invalidateQueries({ queryKey: ['billing-entitlements'] });
  };

    const openInvoiceDrawer = (id: number | null) => {
    setError(null);
    setSelectedInvoiceId(id);
    setReversingPaymentId(null);
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setPayReceiptFile(null);
    setReversalReason('');
    setReceiptInputKey((k) => k + 1);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/invoices', {
        customer_id: Number(customerId),
        invoice_number: invoiceNumber,
        issue_date: issueDate,
        due_date: dueDate,
        total_amount: totalAmount,
        external_reference: externalRef || null,
        description: description || null,
        as_draft: asDraft,
      });
    },
    onSuccess: () => {
      setError(null);
      setShowCreateModal(false);
      setInvoiceNumber('');
      setTotalAmount('');
      setExternalRef('');
      setDescription('');
      setAsDraft(false);
      invalidateFinance();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const paymentMutation = useMutation({
  mutationFn: async () => {
    const formData = new FormData();
    formData.append('amount', payAmount);
    formData.append('payment_date', payDate);
    if (payRef.trim()) formData.append('reference', payRef.trim());
    if (payNotes.trim()) formData.append('notes', payNotes.trim());
    if (payReceiptFile) formData.append('receipt', payReceiptFile);

    await apiClient.post(`/invoices/${selectedInvoiceId}/payments`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  onSuccess: () => {
    setError(null);
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    setPayReceiptFile(null);
    setReceiptInputKey((k) => k + 1);
    invalidateFinance();
  },
  onError: (err) => setError(getApiErrorMessage(err)),
});

  const reverseMutation = useMutation({
    mutationFn: async ({ paymentId, reason }: { paymentId: number; reason: string }) => {
      await apiClient.post(`/payments/${paymentId}/reverse`, { reason });
    },
    onSuccess: () => {
      setError(null);
      setReversingPaymentId(null);
      setReversalReason('');
      invalidateFinance();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ invoiceId, nextStatus }: { invoiceId: number; nextStatus: InvoiceStatus }) => {
      await apiClient.patch(`/invoices/${invoiceId}`, { status: nextStatus });
    },
    onSuccess: () => {
      setError(null);
      invalidateFinance();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleCreateInvoice = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  const handleRecordPayment = (e: FormEvent) => {
    e.preventDefault();
    paymentMutation.mutate();
  };

  const handleConfirmReversal = (e: FormEvent) => {
    e.preventDefault();
    if (reversingPaymentId === null) return;
    reverseMutation.mutate({ paymentId: reversingPaymentId, reason: reversalReason });
  };

  const handleDownloadReceipt = async (paymentId: number, fallbackName?: string | null) => {
  setError(null);
  setDownloadingReceiptId(paymentId);
  try {
    const res = await apiClient.get<Blob>(`/payments/${paymentId}/receipt`, {
      responseType: 'blob',
    });
    const blobUrl = URL.createObjectURL(res.data);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fallbackName || `receipt-payment-${paymentId}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  } catch (err) {
    setError(getApiErrorMessage(err, 'Unable to download receipt file.'));
  } finally {
    setDownloadingReceiptId(null);
  }
};

  const canPayCurrentInvoice =
    detail &&
    canRecordPayments &&
    !['draft', 'paid', 'cancelled', 'written_off'].includes(detail.invoice.status) &&
    Number(detail.invoice.outstanding_amount) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Invoices &amp; Payment Ledger
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Deterministic DECIMAL balances, partial payments, and immutable ledger reversals.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canImportInvoices ? (
            <Link
              to="/imports"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </Link>
          ) : null}

          {canWriteInvoices ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" />
              New Invoice
            </button>
          ) : null}
        </div>
      </div>

      {atInvoiceQuota ? (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="font-semibold">
          Active invoice quota reached ({billingInfo?.usage?.active_invoices_used} /{' '}
          {billingInfo?.usage?.max_active_invoices})
        </div>
        <p className="mt-0.5 text-amber-900">
          Settle existing receivables to free slots or upgrade your plan to unlock higher capacity.
        </p>
      </div>
      <Link
        to="/billing"
        className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
      >
        Upgrade Plan
      </Link>
    </div>
  ) : null}

     {/* Filters */}
<div className="flex flex-col gap-3">

  {/* Search + Dropdowns */}
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input
        type="search"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        placeholder="Search invoice number, reference, or customer…"
        className="w-full rounded-md border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:outline-none"
      />
    </div>

    {/* Status Filter */}
    <select
      value={statusFilter}
      onChange={(e) => {
        setStatusFilter(e.target.value as '' | InvoiceStatus);
        setPage(1);
      }}
      className="rounded-md border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink focus:border-brand-600 focus:outline-none"
    >
      {STATUS_OPTIONS.map((opt) => (
        <option key={opt.value || 'all'} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>

    {/* Sort Dropdown */}
    <select
      aria-label="Sort invoices"
      value={sort}
      onChange={(e) => {
        setSort(e.target.value as 'urgent' | 'largest_balance' | 'most_recent' | 'invoice_number');
        setPage(1);
      }}
      className="rounded-md border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
    >
      <option value="urgent">Sort: Most Urgent (Due Date)</option>
      <option value="largest_balance">Sort: Largest Balance</option>
      <option value="most_recent">Sort: Most Recent</option>
      <option value="invoice_number">Sort: Invoice #</option>
    </select>
  </div>

  {/* Quick Filter Chips */}
  <div className="flex flex-wrap items-center gap-1.5 pt-1">
    {(
      [
        { key: '', label: 'All' },
        { key: 'overdue', label: 'Overdue' },
        { key: 'disputed', label: 'Disputed' },
        { key: 'promised', label: 'Active Promise' },
        { key: 'paused', label: 'Paused' },
      ] as const
    ).map((chip) => (
      <button
        key={chip.key || 'all'}
        type="button"
        onClick={() => {
          setQuickFilter(chip.key);
          setPage(1);
        }}
        className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
          quickFilter === chip.key
            ? 'border-brand-600 bg-brand-50 text-brand-700'
            : 'border-line bg-surface text-ink-muted hover:text-ink'
        }`}
      >
        {chip.label}
      </button>
    ))}
  </div>

</div>

      {/* Invoice Ledger List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading invoices…</div>
        ) : data && data.data.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {data.data.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => openInvoiceDrawer(inv.id)}
                  className="block w-full space-y-2 p-4 text-left hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-financial text-xs font-semibold text-brand-700">
                        {inv.invoice_number}
                      </div>
                      <div className="text-sm font-semibold text-ink">
                        {inv.customer?.company_name ?? 'Unknown'}
                      </div>
                    </div>
                    <StatusBadge status={inv.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={inv.days_overdue > 0 ? 'font-financial font-semibold text-red-700' : 'font-financial text-ink-muted'}>
                      Due {inv.due_date}
                      {inv.days_overdue > 0 ? ` (${inv.days_overdue}d)` : ''}
                    </span>
                    <span className="font-financial font-semibold text-ink">
                      {formatMoney(inv.outstanding_amount, inv.currency)}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-3">Invoice #</th>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Due Date</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.data.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => openInvoiceDrawer(inv.id)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 font-financial text-xs font-semibold text-brand-700">
                        {inv.invoice_number}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-ink">
                        {inv.customer?.company_name ?? 'Unknown'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-financial text-xs">
                        <span className="text-ink-muted">{inv.due_date}</span>
                        {inv.days_overdue > 0 ? (
                          <span className="ml-2 font-semibold text-red-700">{inv.days_overdue}d overdue</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-financial text-xs text-ink-muted">
                        {formatMoney(inv.total_amount, inv.currency)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-financial font-semibold text-ink">
                        {formatMoney(inv.outstanding_amount, inv.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.meta.last_page > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-muted">
                <span>
                  Page {data.meta.current_page} of {data.meta.last_page} ({data.meta.total} total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-line px-3 py-1.5 font-semibold text-ink disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.meta.last_page}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-line px-3 py-1.5 font-semibold text-ink disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="p-8 text-center text-sm text-ink-muted">
            No invoices match this filter. Click <strong>New Invoice</strong> to issue your first receivable.
          </div>
        )}
      </div>

      {/* Create Invoice Modal */}
      {showCreateModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Issue New Invoice</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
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

            <form onSubmit={handleCreateInvoice} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Customer *
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                >
                  <option value="">Select customer…</option>
                  {(customerOptions ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name} ({c.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Invoice Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="INV-2026-001"
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Total Amount *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="2500.00"
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Issue Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  PO / External Reference
                </label>
                <input
                  type="text"
                  value={externalRef}
                  onChange={(e) => setExternalRef(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  checked={asDraft}
                  onChange={(e) => setAsDraft(e.target.checked)}
                  className="rounded border-line"
                />
                Save as Draft (excluded from collections until published)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-10 rounded-md border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="min-h-10 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Saving…' : 'Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Invoice & Payment Ledger Slide-Over Drawer */}
      {selectedInvoiceId !== null ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="flex h-full w-full max-w-2xl flex-col bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-financial text-sm font-semibold text-brand-700">
                    {detail?.invoice.invoice_number ?? 'Invoice'}
                  </span>
                  {detail ? <StatusBadge status={detail.invoice.status} /> : null}
                </div>
                <p className="truncate text-xs text-ink-muted">
                  {detail?.invoice.customer?.company_name ?? ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openInvoiceDrawer(null)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {error ? (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {detailLoading || !detail ? (
                <div className="text-sm text-ink-muted">Loading invoice ledger…</div>
              ) : (
                <>
                  {/* Balance Summary */}
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-canvas p-4 sm:grid-cols-3">
                    <div>
                      <div className="text-xs text-ink-muted">Invoice Total</div>
                      <div className="font-financial mt-1 text-base font-semibold text-ink">
                        {formatMoney(detail.invoice.total_amount, detail.invoice.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Paid (Ledger)</div>
                      <div className="font-financial mt-1 text-base font-semibold text-emerald-700">
                        {formatMoney(detail.invoice.paid_amount, detail.invoice.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Outstanding</div>
                      <div className="font-financial mt-1 text-base font-semibold text-ink">
                        {formatMoney(detail.invoice.outstanding_amount, detail.invoice.currency)}
                      </div>
                    </div>
                  </div>

                  {/* Legal Status Actions */}
                  {canWriteInvoices && !['paid', 'cancelled', 'written_off'].includes(detail.invoice.status) ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {detail.invoice.status === 'draft' ? (
                        <button
                          type="button"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({ invoiceId: detail.invoice.id, nextStatus: 'open' })
                          }
                          className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                        >
                          Publish Invoice
                        </button>
                      ) : null}
                      {Number(detail.invoice.paid_amount) === 0 ? (
                        <button
                          type="button"
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({ invoiceId: detail.invoice.id, nextStatus: 'cancelled' })
                          }
                          className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-slate-50"
                        >
                          Cancel Invoice
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <InvoiceCollectionsPanel invoice={detail.invoice} onChanged={invalidateFinance}/>

                  <InvoiceCommunicationsPanel
                    key={detail.invoice.id}
                    invoice={detail.invoice}
                    onChanged={invalidateFinance}
                  />

                  {/* Record Payment Form */}
                  {canPayCurrentInvoice ? (
                    <form onSubmit={handleRecordPayment} className="space-y-3 rounded-lg border border-line p-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-ink">Record Payment Receipt</h3>
                        <button
                          type="button"
                          onClick={() => setPayAmount(detail.invoice.outstanding_amount)}
                          className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                        >
                          Fill full balance
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={detail.invoice.outstanding_amount}
                          required
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder="Amount"
                          className="font-financial rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                        />
                        <input
                          type="date"
                          required
                          value={payDate}
                          onChange={(e) => setPayDate(e.target.value)}
                          className="font-financial rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="Bank / Wire Ref"
                          className="rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={payNotes}
                          onChange={(e) => setPayNotes(e.target.value)}
                          placeholder="Optional note (e.g., QNB transfer)"
                          className="flex-1 rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={paymentMutation.isPending}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {paymentMutation.isPending ? 'Posting…' : 'Post to Ledger'}
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-line bg-canvas px-3 py-2 text-xs">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-brand-700 hover:underline">
                        <Paperclip className="h-3.5 w-3.5" />
                        <span>
                          {payReceiptFile ? payReceiptFile.name : 'Attach transfer slip / receipt (PDF, PNG, JPG · max 5 MB)'}
                        </span>
                        <input
                          key={receiptInputKey}
                          type="file"
                          accept=".pdf,image/png,image/jpeg,image/webp"
                          onChange={(e) => setPayReceiptFile(e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                      {payReceiptFile ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPayReceiptFile(null);
                            setReceiptInputKey((k) => k + 1);
                          }}
                          className="text-[11px] font-semibold text-red-700 hover:underline"
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                    </form>
                  ) : null}

                  {/* Append-Only Payment Ledger */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Append-Only Payment Ledger ({detail.payments.length})
                    </h3>
                    {detail.payments.length > 0 ? (
                      <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                        {detail.payments.map((entry) => (
                          <li key={entry.id} className="space-y-2 p-3.5 text-xs">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-financial text-sm font-semibold ${
                                      entry.entry_type === 'reversal' ? 'text-red-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {formatMoney(entry.amount, entry.currency)}
                                  </span>
                                  <span className="rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                                    {entry.entry_type}
                                  </span>
                                  {entry.is_reversed ? (
                                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                                      Reversed
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-1 text-ink-muted">
                                  {entry.payment_date} · {entry.recorded_by}
                                  {entry.reference ? ` · Ref: ${entry.reference}` : ''}
                                </div>
                                {entry.notes ? (
                                  <div className="mt-0.5 text-ink">{entry.notes}</div>
                                ) : null}
                                {entry.has_receipt ? (
                                  <button
                                    type="button"
                                    disabled={downloadingReceiptId === entry.id}
                                    onClick={() => {
                                      void handleDownloadReceipt(entry.id, entry.receipt_name);
                                    }}
                                    className="mt-1.5 inline-flex items-center gap-1 rounded border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-60"
                                  >
                                    <Download className="h-3 w-3" />
                                    {downloadingReceiptId === entry.id
                                      ? 'Downloading…'
                                      : entry.receipt_name || 'Download Receipt'}
                                  </button>
                                ) : null}
                              </div>

                              {canReversePayments &&
                              entry.entry_type === 'payment' &&
                              !entry.is_reversed ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReversingPaymentId(entry.id);
                                    setReversalReason('');
                                  }}
                                  className="inline-flex shrink-0 items-center gap-1 rounded border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Reverse
                                </button>
                              ) : null}
                            </div>

                            {reversingPaymentId === entry.id ? (
                              <form
                                onSubmit={handleConfirmReversal}
                                className="flex flex-col gap-2 rounded-md border border-red-200 bg-red-50/70 p-2.5 sm:flex-row"
                              >
                                <input
                                  type="text"
                                  required
                                  minLength={3}
                                  value={reversalReason}
                                  onChange={(e) => setReversalReason(e.target.value)}
                                  placeholder="Mandatory reversal reason (e.g., returned cheque)"
                                  className="flex-1 rounded border border-red-200 bg-white px-2.5 py-1.5 text-xs text-ink focus:outline-none"
                                />
                                <div className="flex gap-1.5">
                                  <button
                                    type="submit"
                                    disabled={reverseMutation.isPending}
                                    className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                                  >
                                    Confirm Reversal
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReversingPaymentId(null)}
                                    className="rounded border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-ink-muted">No payments posted to this invoice yet.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}