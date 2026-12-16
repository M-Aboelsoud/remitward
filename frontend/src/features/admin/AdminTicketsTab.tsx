import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Building2,
  Lock,
  MessageSquare,
  Search,
  Send,
  User as UserIcon,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  AdminTicketSummary,
  SupportTicketDetailResponse,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types/api';

const STATUS_OPTIONS: SupportTicketStatus[] = [
  'open',
  'in_progress',
  'waiting_on_customer',
  'resolved',
  'closed',
];

const PRIORITY_OPTIONS: SupportTicketPriority[] = ['low', 'normal', 'high', 'urgent'];

function priorityBadge(priority: SupportTicketPriority): string {
  switch (priority) {
    case 'urgent':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'high':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'normal':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'low':
      return 'bg-canvas text-ink-muted border-line';
  }
}

export function AdminTicketsTab({
  onOpenOrganization,
  onOpenUserEmail,
}: {
  onOpenOrganization: (organizationId: number) => void;
  onOpenUserEmail: (email: string) => void;
}) {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [replyBody, setReplyBody] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [nextStatus, setNextStatus] = useState<'' | SupportTicketStatus>('');
  const [error, setError] = useState<string | null>(null);

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['admin-tickets', statusFilter, priorityFilter, search],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (priorityFilter !== 'all') params.priority = priorityFilter;
      if (search.trim()) params.search = search.trim();

      const res = await apiClient.get<{ tickets: AdminTicketSummary[] }>('/admin/tickets', {
        params,
      });
      return res.data.tickets;
    },
  });

  const activeId = selectedId ?? tickets?.[0]?.id ?? null;

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['admin-ticket-detail', activeId],
    queryFn: async () => {
      const res = await apiClient.get<SupportTicketDetailResponse>(`/admin/tickets/${activeId}`);
      return res.data;
    },
    enabled: Boolean(activeId),
  });

  const invalidateTickets = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-ticket-detail', activeId] });
    void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  };

  const updateMetaMutation = useMutation({
    mutationFn: async (payload: { status?: SupportTicketStatus; priority?: SupportTicketPriority }) => {
      await apiClient.patch(`/admin/tickets/${activeId}`, payload);
    },
    onSuccess: () => {
      setError(null);
      invalidateTickets();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/admin/tickets/${activeId}/replies`, {
        body: replyBody.trim(),
        is_internal_note: isInternalNote,
        next_status: nextStatus || null,
      });
    },
    onSuccess: () => {
      setError(null);
      setReplyBody('');
      setIsInternalNote(false);
      setNextStatus('');
      invalidateTickets();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleReply = (e: FormEvent) => {
    e.preventDefault();
    if (!activeId || !replyBody.trim()) return;
    replyMutation.mutate();
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket #, subject, email, or name…"
            className="w-full rounded-md border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="all">All Priorities</option>
          {PRIORITY_OPTIONS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Ticket Queue List */}
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:col-span-5">
          <div className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Incoming Queue ({tickets?.length ?? 0})
          </div>
          {isLoading ? (
            <div className="p-5 text-xs text-ink-muted">Loading tickets…</div>
          ) : tickets && tickets.length > 0 ? (
            <ul className="max-h-[38rem] divide-y divide-line overflow-y-auto">
              {tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSelectedId(t.id);
                    }}
                    className={`block w-full space-y-1.5 px-4 py-3 text-left transition-colors ${
                      activeId === t.id ? 'bg-brand-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-brand-700">
                        {t.ticket_number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${priorityBadge(t.priority)}`}
                        >
                          {t.priority}
                        </span>
                        <span className="rounded-full border border-line bg-canvas px-2 py-0.5 text-[10px] font-semibold capitalize text-ink-muted">
                          {t.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>
                    <div className="truncate text-sm font-semibold text-ink">{t.subject}</div>
                    <div className="flex items-center justify-between text-[11px] text-ink-muted">
                      <span className="truncate">
                        {t.requester_email}
                        {t.source === 'public_contact' ? ' · Public Form' : ''}
                      </span>
                      <span className="shrink-0">{t.updated_at.slice(0, 10)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-8 text-center text-xs text-ink-muted">
              No tickets match this filter.
            </div>
          )}
        </div>

        {/* Selected Ticket Detail & Reply Workbench */}
        <div className="flex flex-col rounded-xl border border-line bg-surface shadow-xs lg:col-span-7">
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-xs text-ink-muted">
              <MessageSquare className="h-7 w-7" />
              <p className="mt-2">Select a ticket to inspect and reply.</p>
            </div>
          ) : detailLoading || !detail ? (
            <div className="p-6 text-xs text-ink-muted">Loading conversation…</div>
          ) : (
            <>
              <div className="space-y-3 border-b border-line px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs font-semibold text-brand-700">
                      {detail.ticket.ticket_number} ·{' '}
                      <span className="uppercase text-ink-muted">{detail.ticket.source ?? 'in_app'}</span>
                    </div>
                    <h2 className="mt-0.5 text-base font-semibold text-ink">{detail.ticket.subject}</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {detail.ticket.requester_name} ({detail.ticket.requester_email})
                      {detail.ticket.page_url ? ` · Page: ${detail.ticket.page_url}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Ticket status"
                      value={detail.ticket.status}
                      disabled={updateMetaMutation.isPending}
                      onChange={(e) =>
                        updateMetaMutation.mutate({ status: e.target.value as SupportTicketStatus })
                      }
                      className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold capitalize text-ink"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Ticket priority"
                      value={detail.ticket.priority}
                      disabled={updateMetaMutation.isPending}
                      onChange={(e) =>
                        updateMetaMutation.mutate({
                          priority: e.target.value as SupportTicketPriority,
                        })
                      }
                      className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold capitalize text-ink"
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick Jump Buttons to Resolve Customer Issues */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {detail.ticket.requester_email ? (
                    <button
                      type="button"
                      onClick={() => onOpenUserEmail(detail.ticket.requester_email ?? '')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100"
                    >
                      <UserIcon className="h-3.5 w-3.5 text-brand-600" />
                      Look Up User Account
                    </button>
                  ) : null}
                  {detail.ticket.organization_id ? (
                    <button
                      type="button"
                      onClick={() => onOpenOrganization(detail.ticket.organization_id!)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100"
                    >
                      <Building2 className="h-3.5 w-3.5 text-brand-600" />
                      Open Workspace ({detail.ticket.organization_name ?? `#${detail.ticket.organization_id}`})
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Message Thread (Public + Internal Notes) */}
              <div className="max-h-96 flex-1 space-y-3 overflow-y-auto p-5">
                {detail.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      msg.is_internal_note
                        ? 'border-amber-300 bg-amber-50/70'
                        : msg.author_type === 'admin'
                          ? 'border-brand-200 bg-brand-50/60'
                          : 'border-line bg-canvas'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        {msg.is_internal_note ? <Lock className="h-3 w-3 text-amber-700" /> : null}
                        {msg.author_name}
                        {msg.is_internal_note ? (
                          <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950">
                            Internal Note (Hidden from customer)
                          </span>
                        ) : msg.author_type === 'admin' ? (
                          <span className="rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Support Reply (Emailed)
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted">
                        {msg.created_at.replace('T', ' ').slice(0, 16)}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink">{msg.body}</p>
                  </div>
                ))}
              </div>

              {/* Admin Reply Composer */}
              <form onSubmit={handleReply} className="space-y-3 border-t border-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={isInternalNote}
                      onChange={(e) => setIsInternalNote(e.target.checked)}
                      className="rounded border-line"
                    />
                    Save as private internal note (do not email customer)
                  </label>

                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as '' | SupportTicketStatus)}
                    className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    <option value="">Auto-update status</option>
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        Set status: {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={3}
                  required
                  minLength={2}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={
                    isInternalNote
                      ? 'Add internal investigation notes for platform admins…'
                      : 'Write your reply to the customer (emailed immediately)…'
                  }
                  className="block w-full rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={replyMutation.isPending}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-60 ${
                      isInternalNote
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-brand-600 hover:bg-brand-700'
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {replyMutation.isPending
                      ? 'Saving…'
                      : isInternalNote
                        ? 'Add Internal Note'
                        : 'Send Public Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}