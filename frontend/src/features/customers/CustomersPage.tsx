import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { StatusBadge } from '../../components/finance/StatusBadge';
import type {
  CustomerListItem,
  CustomerShowResponse,
  PaginationMeta,
} from '../../types/api';
import { formatMoney } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

interface CustomerListResponse {
  data: CustomerListItem[];
  meta: PaginationMeta;
}

const CURRENCIES = ['USD', 'QAR', 'EUR', 'GBP', 'AED', 'SAR'];

export function CustomersPage() {
  const { activeOrganization } = useAuth();
  const canWrite = useCan('customers.write');
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [pausedFilter, setPausedFilter] = useState<'all' | 'paused' | 'active'>('all');
  const [page, setPage] = useState(1);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [pauseReason, setPauseReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [termsDays, setTermsDays] = useState('30');
  const [notes, setNotes] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['customers', activeOrganization?.id, search, pausedFilter, page],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, per_page: 20 };
      if (search.trim()) params.search = search.trim();
      if (pausedFilter === 'paused') params.paused = 'true';
      if (pausedFilter === 'active') params.paused = 'false';

      const res = await apiClient.get<CustomerListResponse>('/customers', { params });
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ['customer-detail', activeOrganization?.id, selectedCustomerId],
    queryFn: async () => {
      const res = await apiClient.get<CustomerShowResponse>(`/customers/${selectedCustomerId}`);
      return res.data;
    },
    enabled: Boolean(activeOrganization && selectedCustomerId),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/customers', {
        company_name: companyName,
        contact_name: contactName || null,
        email: email || null,
        phone: phone || null,
        currency,
        payment_terms_days: Number(termsDays) || 30,
        notes: notes || null,
      });
    },
    onSuccess: () => {
      setError(null);
      setShowCreateModal(false);
      setCompanyName('');
      setContactName('');
      setEmail('');
      setPhone('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const togglePauseMutation = useMutation({
    mutationFn: async ({ customerId, paused, reason }: { customerId: number; paused: boolean; reason?: string }) => {
      await apiClient.post(`/customers/${customerId}/toggle-pause`, {
        paused,
        reason: paused ? reason || 'Paused by finance team' : null,
      });
    },
    onSuccess: () => {
      setError(null);
      setPauseReason('');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['customer-detail'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['promises'] });
      queryClient.invalidateQueries({ queryKey: ['disputes'] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Customers</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            B2B debtor directory, payment terms, exposure balances, and collection pause controls.
          </p>
        </div>
        {canWrite ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowCreateModal(true);
            }}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-4 w-4" />
            Add Customer
          </button>
        ) : null}
      </div>

      {/* Filters */}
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
            placeholder="Search company, contact, or billing email…"
            className="w-full rounded-md border border-line bg-surface py-2.5 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <select
          value={pausedFilter}
          onChange={(e) => {
            setPausedFilter(e.target.value as 'all' | 'paused' | 'active');
            setPage(1);
          }}
          className="rounded-md border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="all">All collection states</option>
          <option value="active">Active collections</option>
          <option value="paused">Paused only</option>
        </select>
      </div>

      {/* Directory List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading customers…</div>
        ) : data && data.data.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {data.data.map((customer) => (
                <button
                  key={customer.id}
                  type="button"
                  onClick={() => setSelectedCustomerId(customer.id)}
                  className="block w-full space-y-2 p-4 text-left hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-ink">{customer.company_name}</div>
                      <div className="truncate text-xs text-ink-muted">
                        {customer.contact_name ?? customer.email ?? 'No contact set'}
                      </div>
                    </div>
                    {customer.collections_paused ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <PauseCircle className="h-3 w-3" /> Paused
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      {customer.open_invoices_count} open · {customer.overdue_invoices_count} overdue
                    </span>
                    <span className="font-financial font-semibold text-ink">
                      {formatMoney(customer.outstanding_balance, customer.currency)}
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
                    <th className="px-5 py-3">Company</th>
                    <th className="px-5 py-3">Billing Contact</th>
                    <th className="px-5 py-3">Terms</th>
                    <th className="px-5 py-3">Open / Overdue</th>
                    <th className="px-5 py-3">Collections</th>
                    <th className="px-5 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.data.map((customer) => (
                    <tr
                      key={customer.id}
                      onClick={() => setSelectedCustomerId(customer.id)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3.5 font-semibold text-ink">{customer.company_name}</td>
                      <td className="px-5 py-3.5">
                        <div className="text-ink">{customer.contact_name ?? '—'}</div>
                        <div className="text-xs text-ink-muted">{customer.email ?? 'No email'}</div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-financial text-xs text-ink-muted">
                        Net {customer.payment_terms_days}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-financial text-xs">
                        <span className="text-ink">{customer.open_invoices_count} open</span>
                        {customer.overdue_invoices_count > 0 ? (
                          <span className="ml-2 font-semibold text-red-700">
                            {customer.overdue_invoices_count} overdue
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {customer.collections_paused ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            <PauseCircle className="h-3 w-3" /> Paused
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right font-financial font-semibold text-ink">
                        {formatMoney(customer.outstanding_balance, customer.currency)}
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
            No customers found. Add your first B2B client account to begin issuing invoices.
          </div>
        )}
      </div>

      {/* Create Customer Modal */}
      {showCreateModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Add B2B Customer</h2>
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

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    AP Contact Person
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Billing Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Payment Terms (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={termsDays}
                    onChange={(e) => setTermsDays(e.target.value)}
                    className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Internal Relationship Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>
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
                  {createMutation.isPending ? 'Saving…' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Customer Detail Slide-Over Drawer */}
      {selectedCustomerId !== null ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="flex h-full w-full max-w-xl flex-col bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-ink">
                  {detailData?.customer.company_name ?? 'Customer Account'}
                </h2>
                <p className="truncate text-xs text-ink-muted">
                  {detailData?.customer.email ?? 'No billing email configured'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {detailLoading || !detailData ? (
                <div className="text-sm text-ink-muted">Loading account details…</div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-canvas p-4">
                    <div>
                      <div className="text-xs text-ink-muted">Outstanding Balance</div>
                      <div className="font-financial mt-1 text-lg font-semibold text-ink">
                        {formatMoney(detailData.customer.outstanding_balance ?? '0.00', detailData.customer.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">Terms &amp; Contact</div>
                      <div className="mt-1 text-sm font-medium text-ink">
                        Net {detailData.customer.payment_terms_days} · {detailData.customer.contact_name ?? '—'}
                      </div>
                    </div>
                  </div>

                  {/* Collection Pause Control */}
                  {canWrite ? (
                    <div className="rounded-lg border border-line p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-ink">Collection Guardrail</div>
                          <p className="text-xs text-ink-muted">
                            {detailData.customer.collections_paused
                              ? `Paused: ${detailData.customer.pause_reason ?? 'Manual hold'}`
                              : 'Automated follow-ups permitted per cadence rules.'}
                          </p>
                        </div>
                        {detailData.customer.collections_paused ? (
                          <button
                            type="button"
                            disabled={togglePauseMutation.isPending}
                            onClick={() =>
                              togglePauseMutation.mutate({
                                customerId: detailData.customer.id,
                                paused: false,
                              })
                            }
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                            Resume Collections
                          </button>
                        ) : null}
                      </div>

                      {!detailData.customer.collections_paused ? (
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="text"
                            value={pauseReason}
                            onChange={(e) => setPauseReason(e.target.value)}
                            placeholder="Reason to pause (e.g., VIP renewal negotiation)"
                            className="flex-1 rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={togglePauseMutation.isPending}
                            onClick={() =>
                              togglePauseMutation.mutate({
                                customerId: detailData.customer.id,
                                paused: true,
                                reason: pauseReason,
                              })
                            }
                            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Pause Account
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Customer Invoice History */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Associated Invoices ({detailData.invoices.length})
                    </h3>
                    {detailData.invoices.length > 0 ? (
                      <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                        {detailData.invoices.map((inv) => (
                          <li key={inv.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                            <div>
                              <div className="font-financial font-semibold text-brand-700">
                                {inv.invoice_number}
                              </div>
                              <div className="text-ink-muted">
                                Due {inv.due_date}
                                {inv.days_overdue > 0 ? ` · ${inv.days_overdue}d overdue` : ''}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-financial font-semibold text-ink">
                                {formatMoney(inv.outstanding_amount, inv.currency)}
                              </div>
                              <div className="mt-1">
                                <StatusBadge status={inv.status} />
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-ink-muted">No invoices recorded for this customer yet.</p>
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