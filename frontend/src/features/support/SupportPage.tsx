import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  LifeBuoy,
  MessageSquare,
  Plus,
  Send,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  SupportTicketCategory,
  SupportTicketDetailResponse,
  SupportTicketPriority,
  SupportTicketStatus,
  SupportTicketSummary,
} from '../../types/api';
import { useAuth } from '../auth/authContext';

const CATEGORY_OPTIONS: { value: SupportTicketCategory; label: string }[] = [
  { value: 'billing', label: 'Billing & Subscription' },
  { value: 'workspace', label: 'Workspace & Settings' },
  { value: 'membership', label: 'Team & Permissions' },
  { value: 'technical', label: 'Technical / CSV / Email Issue' },
  { value: 'custom_solution', label: 'Custom Solution / Override Request' },
  { value: 'other', label: 'Other' },
];

const PRIORITY_OPTIONS: { value: SupportTicketPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent (Blocking Collections)' },
];

function statusBadgeClass(status: SupportTicketStatus): string {
  switch (status) {
    case 'open':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    case 'in_progress':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'waiting_on_customer':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'resolved':
    case 'closed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

export function SupportPage() {
  const { activeOrganization } = useAuth();
  const queryClient = useQueryClient();

  const [showNewForm, setShowNewForm] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create ticket fields
  const [category, setCategory] = useState<SupportTicketCategory>('technical');
  const [priority, setPriority] = useState<SupportTicketPriority>('normal');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  // Reply box
  const [replyBody, setReplyBody] = useState('');

  const { data: tickets, isLoading } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: async () => {
      const res = await apiClient.get<{ tickets: SupportTicketSummary[] }>('/support/tickets');
      return res.data.tickets;
    },
  });

  const activeId = selectedTicketId ?? tickets?.[0]?.id ?? null;

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['support-ticket-detail', activeId],
    queryFn: async () => {
      const res = await apiClient.get<SupportTicketDetailResponse>(`/support/tickets/${activeId}`);
      return res.data;
    },
    enabled: Boolean(activeId),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ ticket: { id: number; ticket_number: string } }>(
        '/support/tickets',
        {
          category,
          priority,
          subject: subject.trim(),
          message: message.trim(),
          page_url: window.location.pathname,
          organization_id: activeOrganization?.id ?? null,
        }
      );
      return res.data.ticket;
    },
    onSuccess: (created) => {
      setError(null);
      setShowNewForm(false);
      setSubject('');
      setMessage('');
      setSelectedTicketId(created.id);
      setNotice(`Ticket ${created.ticket_number} created. Our support team has been notified.`);
      void queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/support/tickets/${activeId}/replies`, {
        body: replyBody.trim(),
      });
    },
    onSuccess: () => {
      setError(null);
      setReplyBody('');
      void queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      void queryClient.invalidateQueries({ queryKey: ['support-ticket-detail', activeId] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const closeMutation = useMutation({
  mutationFn: async () => {
    await apiClient.post(`/support/tickets/${activeId}/close`);
  },
  onSuccess: () => {
    setError(null);
    setNotice('Ticket marked as closed.');
    void queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    void queryClient.invalidateQueries({ queryKey: ['support-ticket-detail', activeId] });
  },
  onError: (err) => setError(getApiErrorMessage(err)),
});

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  const handleReply = (e: FormEvent) => {
    e.preventDefault();
    if (!activeId || !replyBody.trim()) return;
    replyMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Help &amp; Support Desk
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Submit billing, membership, or technical requests with your workspace context automatically attached.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowNewForm((prev) => !prev);
          }}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
        >
          <Plus className="h-4 w-4" />
          {showNewForm ? 'Hide Form' : 'Open Support Ticket'}
        </button>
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

      {/* New Ticket Composer */}
      {showNewForm ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">New Support Request</h2>
            {activeOrganization ? (
              <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                Workspace: <strong className="text-ink">{activeOrganization.name}</strong>
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Priority *
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Subject *
            </label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue or request"
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Details *
            </label>
            <textarea
              rows={4}
              required
              minLength={10}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Include invoice numbers, error messages, or requested adjustments…"
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="min-h-10 rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="min-h-10 rounded-md bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {createMutation.isPending ? 'Submitting…' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Split-Pane Ticket Queue & Thread */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:col-span-5">
          <div className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Your Tickets ({tickets?.length ?? 0})
          </div>
          {isLoading ? (
            <div className="p-5 text-sm text-ink-muted">Loading support tickets…</div>
          ) : tickets && tickets.length > 0 ? (
            <ul className="divide-y divide-line">
              {tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSelectedTicketId(t.id);
                    }}
                    className={`block w-full space-y-1.5 px-4 py-3.5 text-left transition-colors ${
                      activeId === t.id ? 'bg-brand-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-brand-700">
                        {t.ticket_number}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusBadgeClass(t.status)}`}
                      >
                        {t.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="truncate text-sm font-semibold text-ink">{t.subject}</div>
                    <div className="flex items-center justify-between text-[11px] text-ink-muted">
                      <span className="capitalize">
                        {t.category.replace(/_/g, ' ')}
                        {t.organization_name ? ` · ${t.organization_name}` : ''}
                      </span>
                      <span>{t.updated_at.slice(0, 10)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-8 text-center">
              <LifeBuoy className="mx-auto h-7 w-7 text-ink-muted" />
              <p className="mt-2 text-xs text-ink-muted">
                No support tickets yet. Click <strong>Open Support Ticket</strong> whenever you need assistance.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-xl border border-line bg-surface shadow-xs lg:col-span-7">
          {!activeId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-xs text-ink-muted">
              <MessageSquare className="h-7 w-7 text-ink-muted" />
              <p className="mt-2">Select a ticket on the left to view the conversation thread.</p>
            </div>
          ) : detailLoading || !detail ? (
            <div className="p-6 text-sm text-ink-muted">Loading conversation…</div>
          ) : (
            <>
              <div className="border-b border-line px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-700">
                        {detail.ticket.ticket_number}
                    </span>

                    <div className="flex items-center gap-2">
                        <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeClass(detail.ticket.status)}`}
                        >
                        {detail.ticket.status.replace(/_/g, ' ')}
                        </span>

                        {detail.ticket.status !== 'closed' ? (
                        <button
                            type="button"
                            disabled={closeMutation.isPending}
                            onClick={() => closeMutation.mutate()}
                            className="rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100 disabled:opacity-60"
                        >
                            {closeMutation.isPending ? 'Closing…' : 'Close Ticket'}
                        </button>
                        ) : null}
                    </div>
                </div>
                <h2 className="mt-1 text-base font-semibold text-ink">{detail.ticket.subject}</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Category: <span className="capitalize">{detail.ticket.category.replace(/_/g, ' ')}</span> · Priority:{' '}
                  <span className="capitalize">{detail.ticket.priority}</span>
                  {detail.ticket.organization_name ? ` · Workspace: ${detail.ticket.organization_name}` : ''}
                </p>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {detail.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      msg.author_type === 'admin'
                        ? 'border-brand-200 bg-brand-50/60'
                        : 'border-line bg-canvas'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {msg.author_name}{' '}
                        {msg.author_type === 'admin' ? (
                          <span className="ml-1 rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            RemitWard Support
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

            {detail.ticket.status === 'closed' ? (
                        <div className="border-t border-line bg-canvas px-5 py-3.5 text-xs text-ink-muted">
                            This ticket is closed and no longer accepts replies. Click{' '}
                            <strong>Open Support Ticket</strong> above if you need further help.
                        </div>
                ) : (
              <form onSubmit={handleReply} className="border-t border-line p-4">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    required
                    minLength={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply to RemitWard Support…"
                    className="flex-1 rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={replyMutation.isPending}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 self-end rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {replyMutation.isPending ? 'Sending…' : 'Send Reply'}
                  </button>
                </div>
              </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}