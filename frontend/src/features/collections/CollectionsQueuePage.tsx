import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  FlaskConical,
  MailCheck,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { StatusBadge } from '../../components/finance/StatusBadge';
import type {
  AiUsageStats,
  BatchDraftSummary,
  CollectionTaskItem,
  CollectionTaskStatus,
  PaginationMeta,
  SchedulerRunSummary,
} from '../../types/api';
import { formatMoney, formatOffsetLabel, formatSuppressionReason } from '../../utils/format';
import { useAuth, useCan } from '../auth/authContext';

interface TaskListResponse {
  data: CollectionTaskItem[];
  meta: PaginationMeta;
}

const TASK_STATUS_STYLES: Record<CollectionTaskStatus, { label: string; classes: string }> = {
  pending_draft: { label: 'Needs AI Draft', classes: 'bg-brand-50 text-brand-700 border-brand-200' },
  pending_approval: { label: 'Awaiting Approval', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  approved: { label: 'Approved', classes: 'bg-sky-50 text-sky-700 border-sky-200' },
  sent: { label: 'Sent', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  skipped: { label: 'Skipped', classes: 'bg-slate-100 text-slate-600 border-slate-200' },
  suppressed: { label: 'Suppressed', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  failed: { label: 'Failed', classes: 'bg-red-50 text-red-700 border-red-200' },
};

const FILTER_OPTIONS: { value: '' | CollectionTaskStatus; label: string }[] = [
  { value: '', label: 'All queue statuses' },
  { value: 'pending_approval', label: 'Awaiting Approval' },
  { value: 'pending_draft', label: 'Needs AI Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'suppressed', label: 'Suppressed by Guardrails' },
  { value: 'skipped', label: 'Skipped Manually' },
  { value: 'failed', label: 'Failed' },
];

export function CollectionsQueuePage() {
  const { activeOrganization } = useAuth();
  const canApprove = useCan('collections.approve');
  const canSend = useCan('collections.send');
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const showWelcome = searchParams.get('welcome') === '1';

  const [statusFilter, setStatusFilter] = useState<'' | CollectionTaskStatus>('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline draft editing state
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');

  // Skip confirmation state
  const [skippingTaskId, setSkippingTaskId] = useState<number | null>(null);
  const [skipReason, setSkipReason] = useState('');

  // Track which individual task is actively mutating
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['collection-tasks', activeOrganization?.id, statusFilter, page],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, per_page: 25 };
      if (statusFilter) params.status = statusFilter;
      const res = await apiClient.get<TaskListResponse>('/collections/tasks', { params });
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const { data: aiUsage } = useQuery({
    queryKey: ['ai-usage', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ usage: AiUsageStats }>('/ai/usage');
      return res.data.usage;
    },
    enabled: Boolean(activeOrganization),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    queryClient.invalidateQueries({ queryKey: ['promises'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
    queryClient.invalidateQueries({ queryKey: ['invoice-messages'] });
  };

  const runSchedulerMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ summary: SchedulerRunSummary }>('/collections/run');
      return res.data.summary;
    },
    onSuccess: (summary) => {
      setError(null);
      setNotice(
        `Invoice scan complete: ${summary.tasks_created} queued for drafting, ${summary.suppressed_tasks} suppressed, ${summary.broken_promises} broken promise(s), ${summary.invoices_blocked} protected by guardrails. Zero emails were sent.`
      );
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const batchDraftMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ summary: BatchDraftSummary; usage: AiUsageStats }>(
        '/collections/tasks/draft-batch',
        { limit: 10 }
      );
      return res.data;
    },
    onSuccess: ({ summary }) => {
      setError(summary.last_error);
      setNotice(
        summary.generated > 0
          ? `Generated ${summary.generated} AI draft(s) ready for your review.`
          : 'No pending tasks required new drafts.'
      );
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const draftSingleMutation = useMutation({
    mutationFn: async (taskId: number) => {
      setBusyTaskId(taskId);
      await apiClient.post(`/collections/tasks/${taskId}/draft`);
    },
    onSuccess: () => {
      setError(null);
      setNotice('AI draft generated and moved to Awaiting Approval.');
      setEditingTaskId(null);
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
    onSettled: () => setBusyTaskId(null),
  });

  const saveDraftMutation = useMutation({
    mutationFn: async ({ taskId, subject, body }: { taskId: number; subject: string; body: string }) => {
      setBusyTaskId(taskId);
      await apiClient.patch(`/collections/tasks/${taskId}/draft`, {
        draft_subject: subject,
        draft_body: body,
      });
    },
    onSuccess: () => {
      setError(null);
      setEditingTaskId(null);
      setNotice('Draft edits saved.');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
    onSettled: () => setBusyTaskId(null),
  });

  const approveSendMutation = useMutation({
    mutationFn: async ({
      taskId,
      subject,
      body,
    }: {
      taskId: number;
      subject?: string;
      body?: string;
    }) => {
      setBusyTaskId(taskId);
      const payload =
        subject !== undefined && body !== undefined
          ? { draft_subject: subject, draft_body: body }
          : {};
      await apiClient.post(`/collections/tasks/${taskId}/approve-send`, payload);
    },
    onSuccess: () => {
      setError(null);
      setEditingTaskId(null);
      setNotice('Email approved, dispatched, and logged to the invoice communication timeline.');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
    onSettled: () => setBusyTaskId(null),
  });

  const skipMutation = useMutation({
    mutationFn: async ({ taskId, reason }: { taskId: number; reason: string }) => {
      setBusyTaskId(taskId);
      await apiClient.post(`/collections/tasks/${taskId}/skip`, {
        reason: reason.trim() || 'skipped_by_user',
      });
    },
    onSuccess: () => {
      setError(null);
      setSkippingTaskId(null);
      setSkipReason('');
      setEditingTaskId(null);
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
    onSettled: () => setBusyTaskId(null),
  });

  const startEditing = (task: CollectionTaskItem) => {
    setError(null);
    setSkippingTaskId(null);
    setEditingTaskId(task.id);
    setEditSubject(task.draft_subject ?? '');
    setEditBody(task.draft_body ?? '');
  };

  const pendingDraftCount = (data?.data ?? []).filter((t) => t.status === 'pending_draft').length;
  const usagePercent =
    aiUsage && aiUsage.limit > 0 ? Math.min(100, Math.round((aiUsage.used / aiUsage.limit) * 100)) : 0;

  return (
    <div className="space-y-6">
      {showWelcome ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Workspace setup complete!</p>
              <p className="mt-0.5 text-emerald-900">
                Click <strong>Scan Overdue Invoices</strong> to queue follow-ups safely. Nothing is ever sent until you review and click <strong>Approve &amp; Send</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('welcome');
              setSearchParams(next, { replace: true });
            }}
            className="font-semibold text-emerald-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            AI Approval Inbox
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Draft-only queue—every reminder waits here for your review, inline edits, and 1-click sign-off before sending.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            to="/collections/rules"
            className="inline-flex min-h-10 items-center justify-center rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50"
          >
            Cadence Policy
          </Link>
          {canApprove ? (
            <>
              <button
                type="button"
                disabled={runSchedulerMutation.isPending}
                onClick={() => runSchedulerMutation.mutate()}
                title="Scans open and overdue invoices against your cadence rules to queue drafts (sends zero emails)."
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {runSchedulerMutation.isPending ? 'Scanning invoices…' : 'Scan Overdue Invoices'}
              </button>
              <button
                type="button"
                disabled={batchDraftMutation.isPending || pendingDraftCount === 0}
                onClick={() => batchDraftMutation.mutate()}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {batchDraftMutation.isPending
                  ? 'Drafting batch…'
                  : `Draft Pending (${pendingDraftCount})`}
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* 3-Step Guided Workflow Strip */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-line bg-surface p-3.5 shadow-xs sm:grid-cols-3">
        <div className="flex items-start gap-2.5 rounded-lg bg-canvas px-3 py-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
            1
          </span>
          <div className="text-xs">
            <div className="font-semibold text-ink">Scan Invoices</div>
            <div className="text-ink-muted">Queues due items safely (0 emails sent).</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5 rounded-lg bg-canvas px-3 py-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
            2
          </span>
          <div className="text-xs">
            <div className="font-semibold text-ink">Generate AI Drafts</div>
            <div className="text-ink-muted">Writes tone-calibrated copy from ledger facts.</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5 rounded-lg bg-canvas px-3 py-2.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">
            3
          </span>
          <div className="text-xs">
            <div className="font-semibold text-ink">Review &amp; Approve</div>
            <div className="text-ink-muted">Edit inline, skip, or approve &amp; send.</div>
          </div>
        </div>
      </div>

      {/* AI Credits & Guardrail Status Strip */}
      {aiUsage ? (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs sm:grid-cols-12 sm:items-center">
          <div className="sm:col-span-6">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-ink">
                <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                Monthly AI Draft Credits
              </span>
              <span className="font-financial font-semibold text-ink">
                {aiUsage.used} / {aiUsage.limit}{' '}
                <span className="font-normal text-ink-muted">({aiUsage.remaining} left)</span>
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  usagePercent >= 90 ? 'bg-red-600' : usagePercent >= 70 ? 'bg-amber-500' : 'bg-brand-600'
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-6 sm:justify-end">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Human Approval Required
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink">
              Auto-Halt on Payment / Dispute
            </span>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold text-emerald-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as '' | CollectionTaskStatus);
            setPage(1);
          }}
          className="rounded-md border border-line bg-surface px-3 py-2 text-sm font-medium text-ink focus:border-brand-600 focus:outline-none"
        >
          {FILTER_OPTIONS.map((opt) => (
            <option key={opt.value || 'all'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {data ? (
          <span className="font-financial text-xs text-ink-muted">
            {data.meta.total} task(s)
          </span>
        ) : null}
      </div>

      {/* Interactive Approval Queue List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading approval inbox…</div>
        ) : data && data.data.length > 0 ? (
          <>
            <ul className="divide-y divide-line">
              {data.data.map((task) => {
                const badge = TASK_STATUS_STYLES[task.status] ?? TASK_STATUS_STYLES.pending_draft;
                const isEditing = editingTaskId === task.id;
                const isBusy = busyTaskId === task.id;
                const isOpen =
                  task.status === 'pending_draft' ||
                  task.status === 'pending_approval' ||
                  task.status === 'approved';
                const hasDraft = Boolean(task.draft_subject && task.draft_body);

                return (
                  <li key={task.id} className="space-y-4 p-4 sm:p-5">
                    {/* Top Row: Context + Balance */}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-financial text-xs font-semibold text-brand-700">
                            {task.invoice_number ?? `Invoice #${task.invoice_id}`}
                          </span>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.classes}`}>
                            {badge.label}
                          </span>
                          {task.invoice_status ? <StatusBadge status={task.invoice_status} /> : null}
                          {task.invoice_is_sample ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <FlaskConical className="h-3 w-3" />
                              Sample · Live Send Blocked
                            </span>
                          ) : null}
                        </div>

                        <div className="text-sm font-semibold text-ink">
                          {task.customer_name}{' '}
                          <span className="text-xs font-normal text-ink-muted">
                            ({task.customer_email ?? 'No billing email'})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                          <span>
                            Stage: <strong className="text-ink">{task.rule_name}</strong> (
                            {formatOffsetLabel(task.trigger_days_offset)})
                          </span>
                          <span>
                            Tone: <strong className="capitalize text-ink">{task.tone}</strong>
                          </span>
                          <span className="font-financial">Scheduled: {task.scheduled_for}</span>
                        </div>

                        {task.suppression_reason ? (
                          <div className="text-xs font-medium text-amber-800">
                            Guardrail note: {formatSuppressionReason(task.suppression_reason)}
                          </div>
                        ) : null}
                      </div>

                      <div className="shrink-0 text-left sm:text-right">
                        <div className="font-financial text-base font-semibold text-ink">
                          {formatMoney(task.outstanding_amount, task.currency)}
                        </div>
                        {task.invoice_due_date ? (
                          <div className="font-financial text-[11px] text-ink-muted">
                            Due {task.invoice_due_date}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* AI Draft Preview or Inline Editor */}
                    {hasDraft || isEditing ? (
                      <div className="rounded-lg border border-line bg-canvas p-3.5 sm:p-4">
                        {/* Payment Details Updated Notice */}
                        {task.payment_details_outdated ? (
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                            <span>
                              Workspace bank/IBAN details were updated after this draft was generated. Click{' '}
                              <strong>Regenerate</strong> to include them.
                            </span>
                          </div>
                        ) : null}
                        {task.ai_rationale ? (
                          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-brand-100 bg-brand-50/70 px-3 py-2 text-xs text-brand-900">
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                            <span className="flex-1">{task.ai_rationale}</span>
                            {task.ai_provider ? (
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-brand-700">
                                {task.ai_provider}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        {isEditing ? (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                                Email Subject
                              </label>
                              <input
                                type="text"
                                value={editSubject}
                                onChange={(e) => setEditSubject(e.target.value)}
                                className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                                Email Body (Plain Text)
                              </label>
                              <textarea
                                rows={7}
                                value={editBody}
                                onChange={(e) => setEditBody(e.target.value)}
                                className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 font-sans text-sm leading-relaxed text-ink focus:border-brand-600 focus:outline-none"
                              />
                            </div>
                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="min-h-9 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || saveDraftMutation.isPending}
                                onClick={() =>
                                  saveDraftMutation.mutate({
                                    taskId: task.id,
                                    subject: editSubject,
                                    body: editBody,
                                  })
                                }
                                className="min-h-9 rounded-md border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50 disabled:opacity-50"
                              >
                                Save Draft Only
                              </button>
                              {canSend && !task.invoice_is_sample ? (
                                <button
                                  type="button"
                                  disabled={isBusy || approveSendMutation.isPending}
                                  onClick={() =>
                                    approveSendMutation.mutate({
                                      taskId: task.id,
                                      subject: editSubject,
                                      body: editBody,
                                    })
                                  }
                                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  Save, Approve &amp; Send
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 text-xs">
                            <div className="font-semibold text-ink">
                              Subject: <span className="font-medium">{task.draft_subject}</span>
                            </div>
                            <pre className="whitespace-pre-wrap font-sans leading-relaxed text-ink-muted">
                              {task.draft_body}
                            </pre>
                            {task.sent_at ? (
                              <div className="flex items-center gap-1.5 pt-1 text-[11px] font-medium text-emerald-700">
                                <MailCheck className="h-3.5 w-3.5" />
                                Dispatched {task.sent_at.slice(0, 16).replace('T', ' ')} UTC
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Action Controls */}
                    {isOpen && !isEditing && (canApprove || canSend) ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {task.status === 'pending_draft' && canApprove ? (
                            <button
                              type="button"
                              disabled={isBusy || draftSingleMutation.isPending}
                              onClick={() => draftSingleMutation.mutate(task.id)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {isBusy ? 'Generating draft…' : 'Generate AI Draft'}
                            </button>
                          ) : null}

                          {task.status === 'pending_approval' ? (
                            <>
                              {canSend ? (
                                task.invoice_is_sample ? (
                                  <button
                                    type="button"
                                    disabled
                                    title="Sample sandbox invoices are hard-blocked from sending emails."
                                    className="inline-flex min-h-9 cursor-not-allowed items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-800"
                                  >
                                    <FlaskConical className="h-3.5 w-3.5" />
                                    Live Send Blocked (Sample)
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy || approveSendMutation.isPending}
                                    onClick={() => approveSendMutation.mutate({ taskId: task.id })}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    {isBusy ? 'Sending…' : 'Approve & Send'}
                                  </button>
                                )
                              ) : null}

                              {canApprove ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => startEditing(task)}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    Edit Copy
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy || draftSingleMutation.isPending}
                                    onClick={() => draftSingleMutation.mutate(task.id)}
                                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-slate-50 hover:text-ink"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Regenerate
                                  </button>
                                </>
                              ) : null}
                            </>
                          ) : null}
                        </div>

                        {canApprove ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setSkippingTaskId(task.id);
                              setSkipReason('');
                            }}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-slate-50 hover:text-ink"
                          >
                            <SkipForward className="h-3.5 w-3.5" />
                            Skip Task
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Skip Confirmation Bar */}
                    {skippingTaskId === task.id ? (
                      <div className="flex flex-col gap-2 rounded-lg border border-line bg-canvas p-3 sm:flex-row">
                        <input
                          type="text"
                          value={skipReason}
                          onChange={(e) => setSkipReason(e.target.value)}
                          placeholder="Optional note (e.g., spoke on phone, waiting for bank proof)"
                          className="flex-1 rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-600 focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={skipMutation.isPending}
                            onClick={() => skipMutation.mutate({ taskId: task.id, reason: skipReason })}
                            className="rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Confirm Skip
                          </button>
                          <button
                            type="button"
                            onClick={() => setSkippingTaskId(null)}
                            className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {data.meta.last_page > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-muted">
                <span>
                  Page {data.meta.current_page} of {data.meta.last_page}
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
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-ink">
              Your Approval Inbox is clear
            </h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
              Scan your open and overdue invoices to queue upcoming reminders for AI drafting—or import an Excel/CSV invoice sheet first if your ledger is empty.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              {canApprove ? (
                <button
                  type="button"
                  disabled={runSchedulerMutation.isPending}
                  onClick={() => runSchedulerMutation.mutate()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runSchedulerMutation.isPending ? 'Scanning invoices…' : 'Scan Overdue Invoices'}
                </button>
              ) : null}
              <Link
                to="/imports"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Excel / CSV
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}