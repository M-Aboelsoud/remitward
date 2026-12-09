import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Play,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { StatusBadge } from '../../components/finance/StatusBadge';
import type {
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
  pending_draft: { label: 'Ready for AI Draft', classes: 'bg-brand-50 text-brand-700 border-brand-200' },
  pending_approval: { label: 'Awaiting Approval', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  approved: { label: 'Approved', classes: 'bg-sky-50 text-sky-700 border-sky-200' },
  sent: { label: 'Sent', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  skipped: { label: 'Skipped', classes: 'bg-slate-100 text-slate-600 border-slate-200' },
  suppressed: { label: 'Suppressed', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  failed: { label: 'Failed', classes: 'bg-red-50 text-red-700 border-red-200' },
};

const FILTER_OPTIONS: { value: '' | CollectionTaskStatus; label: string }[] = [
  { value: '', label: 'All queue statuses' },
  { value: 'pending_draft', label: 'Ready for AI Draft' },
  { value: 'pending_approval', label: 'Awaiting Approval' },
  { value: 'suppressed', label: 'Suppressed by Guardrails' },
  { value: 'skipped', label: 'Skipped Manually' },
  { value: 'sent', label: 'Sent' },
  { value: 'failed', label: 'Failed' },
];

export function CollectionsQueuePage() {
  const { activeOrganization } = useAuth();
  const canApprove = useCan('collections.approve');
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'' | CollectionTaskStatus>('');
  const [page, setPage] = useState(1);
  const [runResult, setRunResult] = useState<SchedulerRunSummary | null>(null);
  const [skippingTaskId, setSkippingTaskId] = useState<number | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [error, setError] = useState<string | null>(null);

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

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    queryClient.invalidateQueries({ queryKey: ['promises'] });
    queryClient.invalidateQueries({ queryKey: ['invoices'] });
  };

  const runSchedulerMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ summary: SchedulerRunSummary }>('/collections/run');
      return res.data.summary;
    },
    onSuccess: (summary) => {
      setError(null);
      setRunResult(summary);
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const skipMutation = useMutation({
    mutationFn: async ({ taskId, reason }: { taskId: number; reason: string }) => {
      await apiClient.post(`/collections/tasks/${taskId}/skip`, {
        reason: reason.trim() || 'skipped_by_user',
      });
    },
    onSuccess: () => {
      setError(null);
      setSkippingTaskId(null);
      setSkipReason('');
      invalidateAll();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const isOpenStatus = (status: CollectionTaskStatus) =>
    status === 'pending_draft' || status === 'pending_approval' || status === 'approved';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Collections Approval Queue
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Deterministic follow-up tasks filtered by suppression guardrails, queued for review and dispatch.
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
            <button
              type="button"
              disabled={runSchedulerMutation.isPending}
              onClick={() => runSchedulerMutation.mutate()}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {runSchedulerMutation.isPending ? 'Evaluating invoices…' : 'Run Scheduler Now'}
            </button>
          ) : null}
        </div>
      </div>

      {/* PR #7 AI Drafting Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-brand-100 bg-brand-50/70 p-4 text-xs text-brand-950">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        <div>
          <span className="font-semibold">Scheduler &amp; Guardrails Active — AI Drafting Unlocks Next (PR #7): </span>
          <span className="text-brand-900">
            Click <strong>Run Scheduler Now</strong> to evaluate your live invoices against your cadence rules, expire overdue promises, and queue eligible follow-ups. In PR #7, Gemini will generate tone-aware email drafts for each queued task with 1-click Resend dispatch.
          </span>
        </div>
      </div>

      {runResult ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Scheduler finished: <strong>{runResult.tasks_created}</strong> task(s) queued,{' '}
              <strong>{runResult.suppressed_tasks}</strong> suppressed,{' '}
              <strong>{runResult.broken_promises}</strong> broken promise(s) detected,{' '}
              <strong>{runResult.invoices_blocked}</strong> invoice(s) protected by guardrails.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRunResult(null)}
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

      {/* Queue List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading collection tasks…</div>
        ) : data && data.data.length > 0 ? (
          <>
            <ul className="divide-y divide-line">
              {data.data.map((task) => {
                const badge = TASK_STATUS_STYLES[task.status] ?? TASK_STATUS_STYLES.pending_draft;
                return (
                  <li key={task.id} className="space-y-3 p-4 sm:p-5">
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
                              Sample · Live Email Blocked
                            </span>
                          ) : null}
                        </div>

                        <div className="text-sm font-semibold text-ink">
                          {task.customer_name}{' '}
                          <span className="font-normal text-xs text-ink-muted">
                            ({task.customer_email ?? 'No email'})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                          <span>
                            Stage: <strong className="text-ink">{task.rule_name}</strong> ({formatOffsetLabel(task.trigger_days_offset)})
                          </span>
                          <span>
                            Tone: <strong className="capitalize text-ink">{task.tone}</strong>
                          </span>
                          <span className="font-financial">Scheduled: {task.scheduled_for}</span>
                        </div>

                        {task.suppression_reason ? (
                          <div className="text-xs font-medium text-amber-800">
                            Reason: {formatSuppressionReason(task.suppression_reason)}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
                        <div className="text-left sm:text-right">
                          <div className="font-financial text-base font-semibold text-ink">
                            {formatMoney(task.outstanding_amount, task.currency)}
                          </div>
                          {task.invoice_due_date ? (
                            <div className="font-financial text-[11px] text-ink-muted">
                              Due {task.invoice_due_date}
                            </div>
                          ) : null}
                        </div>

                        {canApprove && isOpenStatus(task.status) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSkippingTaskId(task.id);
                              setSkipReason('');
                            }}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
                          >
                            <SkipForward className="h-3.5 w-3.5" />
                            Skip Task
                          </button>
                        ) : null}
                      </div>
                    </div>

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
          <div className="p-8 text-center text-sm text-ink-muted">
            No collection tasks in this view yet. Click <strong>Run Scheduler Now</strong> to evaluate open and overdue invoices against your cadence rules.
          </div>
        )}
      </div>
    </div>
  );
}