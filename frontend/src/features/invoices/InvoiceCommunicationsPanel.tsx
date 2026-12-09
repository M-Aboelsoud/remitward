import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Mail,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  DisputeReason,
  EmailDeliveryStatus,
  EmailMessageItem,
  InvoiceItem,
} from '../../types/api';
import { formatReplyClassification, todayIsoDate } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

interface InvoiceCommunicationsPanelProps {
  invoice: InvoiceItem;
  onChanged: () => void;
}

const DELIVERY_STYLES: Record<EmailDeliveryStatus, string> = {
  queued: 'bg-slate-100 text-slate-600 border-slate-200',
  sent: 'bg-blue-50 text-blue-700 border-blue-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bounced: 'bg-red-50 text-red-700 border-red-200',
  complained: 'bg-red-50 text-red-800 border-red-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  received: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export function InvoiceCommunicationsPanel({ invoice, onChanged }: InvoiceCommunicationsPanelProps) {
  const { activeOrganization } = useAuth();
  const canClassify = useCan('collections.approve');
  const canManageDisputes = useCan('disputes.manage');
  const queryClient = useQueryClient();

  const [showReplyForm, setShowReplyForm] = useState(false);
  const [fromEmail, setFromEmail] = useState(invoice.customer?.email ?? '');
  const [subject, setSubject] = useState(`Re: Invoice ${invoice.invoice_number}`);
  const [bodyText, setBodyText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);

  const { data: messages, isLoading } = useQuery({
    queryKey: ['invoice-messages', activeOrganization?.id, invoice.id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: EmailMessageItem[] }>(`/invoices/${invoice.id}/messages`);
      return res.data.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['invoice-messages', activeOrganization?.id, invoice.id] });
    queryClient.invalidateQueries({ queryKey: ['invoice-promises', activeOrganization?.id, invoice.id] });
    queryClient.invalidateQueries({ queryKey: ['invoice-disputes', activeOrganization?.id, invoice.id] });
    queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
    onChanged();
  };

  const classifyMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: EmailMessageItem }>(
        `/invoices/${invoice.id}/replies/classify`,
        {
          from_email: fromEmail.trim(),
          subject: subject.trim(),
          body_text: bodyText.trim(),
        }
      );
      return res.data.message;
    },
    onSuccess: (msg) => {
      setError(null);
      setBodyText('');
      setShowReplyForm(false);
      setHandoffNotice(`Reply classified as "${formatReplyClassification(msg.ai_classification)}".`);
      refreshAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const quickPromiseMutation = useMutation({
    mutationFn: async (msg: EmailMessageItem) => {
      const targetDate = msg.ai_extracted?.promised_date ?? todayIsoDate();
      const targetAmount = msg.ai_extracted?.promised_amount ?? invoice.outstanding_amount;
      await apiClient.post(`/invoices/${invoice.id}/promises`, {
        promised_amount: targetAmount,
        promised_date: targetDate,
        notes: msg.ai_summary ?? `Logged from customer reply: ${msg.subject}`,
      });
    },
    onSuccess: () => {
      setError(null);
      setHandoffNotice('Payment promise created from classified reply — reminders paused.');
      refreshAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const quickDisputeMutation = useMutation({
    mutationFn: async (msg: EmailMessageItem) => {
      const reason: DisputeReason = msg.ai_extracted?.dispute_reason ?? 'other';
      await apiClient.post(`/invoices/${invoice.id}/disputes`, {
        reason_code: reason,
        summary: msg.ai_summary ?? msg.body_text.slice(0, 250),
      });
    },
    onSuccess: () => {
      setError(null);
      setHandoffNotice('Dispute opened from classified reply — collections frozen.');
      refreshAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleClassifySubmit = (e: FormEvent) => {
    e.preventDefault();
    classifyMutation.mutate();
  };

  const isCollectible =
    !['draft', 'paid', 'cancelled', 'written_off'].includes(invoice.status) &&
    Number(invoice.outstanding_amount) > 0;

  return (
    <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Mail className="h-3.5 w-3.5 text-brand-600" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Email Timeline &amp; AI Reply Triage ({messages?.length ?? 0})
          </h3>
        </div>

        {canClassify ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowReplyForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink hover:bg-slate-100"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-600" />
            {showReplyForm ? 'Close Form' : 'Log & Classify Reply'}
          </button>
        ) : null}
      </div>

      {handoffNotice ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            {handoffNotice}
          </span>
          <button
            type="button"
            onClick={() => setHandoffNotice(null)}
            className="font-semibold text-emerald-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {showReplyForm ? (
        <form onSubmit={handleClassifySubmit} className="space-y-2.5 rounded-md border border-line bg-canvas p-3 text-xs">
          <p className="text-ink-muted">
            Paste a customer&apos;s email reply so AI can detect payment promises, disputes, or already-paid claims automatically.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="email"
              required
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="Customer sender email"
              className="rounded border border-line bg-surface px-2.5 py-1.5 text-ink focus:border-brand-600 focus:outline-none"
            />
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Reply subject"
              className="rounded border border-line bg-surface px-2.5 py-1.5 text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>
          <textarea
            rows={3}
            required
            minLength={5}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="e.g., Hi team, we scheduled your wire in our payment run for 2026-12-20."
            className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-ink focus:border-brand-600 focus:outline-none"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowReplyForm(false)}
              className="rounded border border-line bg-surface px-2.5 py-1 font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={classifyMutation.isPending}
              className="inline-flex items-center gap-1 rounded bg-brand-600 px-3 py-1 font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <Sparkles className="h-3 w-3" />
              {classifyMutation.isPending ? 'Classifying…' : 'Classify Reply'}
            </button>
          </div>
        </form>
      ) : null}

      {isLoading ? (
        <div className="text-xs text-ink-muted">Loading message timeline…</div>
      ) : messages && messages.length > 0 ? (
        <ul className="divide-y divide-line rounded-md border border-line">
          {messages.map((msg) => (
            <li key={msg.id} className="space-y-2 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {msg.direction === 'outbound' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-ink">
                      <ArrowUpRight className="h-3.5 w-3.5 text-brand-600" />
                      Outbound
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-indigo-700">
                      <ArrowDownLeft className="h-3.5 w-3.5" />
                      Inbound Reply
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      DELIVERY_STYLES[msg.status] ?? DELIVERY_STYLES.sent
                    }`}
                  >
                    {msg.status}
                  </span>
                  {msg.ai_classification ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                      <Sparkles className="h-2.5 w-2.5" />
                      {formatReplyClassification(msg.ai_classification)}
                    </span>
                  ) : null}
                </div>
                <span className="font-financial text-[11px] text-ink-muted">
                  {msg.created_at ? msg.created_at.slice(0, 10) : ''}
                </span>
              </div>

              <div className="font-medium text-ink">{msg.subject}</div>
              <div className="text-[11px] text-ink-muted">
                From {msg.from_email} → {msg.to_email}
              </div>
              <p className="whitespace-pre-wrap text-ink-muted">{msg.body_text}</p>

              {msg.ai_summary ? (
                <div className="space-y-2 rounded-md border border-brand-100 bg-brand-50/50 p-2.5">
                  <div className="text-brand-950">
                    <strong>AI Summary:</strong> {msg.ai_summary}
                  </div>
                  {msg.ai_extracted?.suggested_action ? (
                    <div className="text-[11px] text-brand-800">
                      Next step: {msg.ai_extracted.suggested_action}
                    </div>
                  ) : null}

                  {/* 1-Click Action Handoffs */}
                  {isCollectible && msg.ai_classification === 'promise_to_pay' && canClassify ? (
                    <button
                      type="button"
                      disabled={quickPromiseMutation.isPending}
                      onClick={() => quickPromiseMutation.mutate(msg)}
                      className="inline-flex items-center gap-1.5 rounded bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      <CalendarClock className="h-3 w-3" />
                      {quickPromiseMutation.isPending
                        ? 'Creating promise…'
                        : `Log Promise${msg.ai_extracted?.promised_date ? ` (${msg.ai_extracted.promised_date})` : ''}`}
                    </button>
                  ) : null}

                  {isCollectible &&
                  msg.ai_classification === 'dispute' &&
                  invoice.status !== 'disputed' &&
                  canManageDisputes ? (
                    <button
                      type="button"
                      disabled={quickDisputeMutation.isPending}
                      onClick={() => quickDisputeMutation.mutate(msg)}
                      className="inline-flex items-center gap-1.5 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      {quickDisputeMutation.isPending ? 'Opening dispute…' : 'Open Dispute & Freeze Collections'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-muted">
          No collection emails or customer replies logged for this invoice yet.
        </p>
      )}
    </div>
  );
}