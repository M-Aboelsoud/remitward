import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  MailCheck,
  Pencil,
  Search,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { AdminUserItem } from '../../types/api';

type UserActionModal =
  | null
  | { type: 'force_reset'; user: AdminUserItem }
  | { type: 'verify_email'; user: AdminUserItem }
  | { type: 'update_email'; user: AdminUserItem }
  | { type: 'revoke_sessions'; user: AdminUserItem }
  | { type: 'toggle_suspend'; user: AdminUserItem };

export function AdminUsersTab({
  search,
  onSearchChange,
  onOpenOrganization,
}: {
  search: string;
  onSearchChange: (next: string) => void;
  onOpenOrganization: (organizationId: number) => void;
}) {
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'all' | 'unverified' | 'suspended' | 'admins'>('all');
  const [modal, setModal] = useState<UserActionModal>(null);
  const [reason, setReason] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [markVerified, setMarkVerified] = useState(true);

  const [notice, setNotice] = useState<string | null>(null);
  const [generatedResetUrl, setGeneratedResetUrl] = useState<string | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users', search, filter],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (search.trim()) params.search = search.trim();
      if (filter !== 'all') params.filter = filter;

      const res = await apiClient.get<{ users: AdminUserItem[] }>('/admin/users', { params });
      return res.data.users;
    },
  });

  const actionMutation = useMutation({
    mutationFn: async () => {
      if (!modal) return { message: '', reset_url: null as string | null };
      const uid = modal.user.id;
      const trimmedReason = reason.trim();

      if (modal.type === 'force_reset') {
        const res = await apiClient.post<{ message: string; reset_url: string | null }>(
          `/admin/users/${uid}/force-password-reset`,
          { reason: trimmedReason }
        );
        return res.data;
      }

      if (modal.type === 'verify_email') {
        const res = await apiClient.post<{ message: string }>(`/admin/users/${uid}/verify-email`, {
          reason: trimmedReason,
        });
        return { message: res.data.message, reset_url: null };
      }

      if (modal.type === 'update_email') {
        const res = await apiClient.patch<{ message: string }>(`/admin/users/${uid}/email`, {
          email: newEmail.trim(),
          mark_verified: markVerified,
          reason: trimmedReason,
        });
        return { message: res.data.message, reset_url: null };
      }

      if (modal.type === 'revoke_sessions') {
        const res = await apiClient.post<{ message: string }>(
          `/admin/users/${uid}/revoke-sessions`,
          { reason: trimmedReason }
        );
        return { message: res.data.message, reset_url: null };
      }

      const res = await apiClient.post<{ message: string }>(`/admin/users/${uid}/toggle-suspend`, {
        reason: trimmedReason,
      });
      return { message: res.data.message, reset_url: null };
    },
    onSuccess: (res) => {
      setError(null);
      setNotice(res.message);
      setGeneratedResetUrl(res.reset_url ?? null);
      setModal(null);
      setReason('');
      setNewEmail('');
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const openModal = (next: UserActionModal) => {
    setError(null);
    setReason('');
    setNewEmail(next?.type === 'update_email' ? next.user.email : '');
    setMarkVerified(true);
    setModal(next);
  };

  const handleConfirm = (e: FormEvent) => {
    e.preventDefault();
    actionMutation.mutate();
  };

  const handleCopyReset = async () => {
    if (!generatedResetUrl) return;
    await navigator.clipboard.writeText(generatedResetUrl);
    setCopiedReset(true);
    setTimeout(() => setCopiedReset(false), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Find account by email, full name, or numeric user ID…"
            className="w-full rounded-md border border-line bg-surface py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <select
          value={filter}
          onChange={(e) =>
            setFilter(e.target.value as 'all' | 'unverified' | 'suspended' | 'admins')
          }
          className="rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="all">All Users</option>
          <option value="unverified">Unverified Email</option>
          <option value="suspended">Suspended</option>
          <option value="admins">Super-Admins</option>
        </select>
      </div>

      {notice ? (
        <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setGeneratedResetUrl(null);
              }}
              className="font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
          {generatedResetUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-300 bg-white px-3 py-2">
              <span className="truncate font-mono text-[11px] text-emerald-900">
                {generatedResetUrl}
              </span>
              <button
                type="button"
                onClick={() => {
                  void handleCopyReset();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-300 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                {copiedReset ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedReset ? 'Copied' : 'Copy Reset URL'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {error && !modal ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-xs text-ink-muted">Searching user accounts…</div>
        ) : users && users.length > 0 ? (
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <li key={u.id} className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{u.name}</span>
                      <span className="font-mono text-xs text-ink-muted">#{u.id}</span>
                      {u.is_super_admin ? (
                        <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Super-Admin
                        </span>
                      ) : null}
                      {u.email_verified_at ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Verified
                        </span>
                      ) : (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Unverified
                        </span>
                      )}
                      {u.suspended_at ? (
                        <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                          Suspended
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-ink-muted">
                      <strong className="text-ink">{u.email}</strong>
                      {u.job_title ? ` · ${u.job_title}` : ''}
                      {u.last_login_at ? ` · Last login: ${u.last_login_at.slice(0, 10)}` : ''}
                    </div>
                    {u.memberships.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {u.memberships.map((m) => (
                          <button
                            key={m.organization_id}
                            type="button"
                            onClick={() => onOpenOrganization(m.organization_id)}
                            className="rounded border border-line bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink hover:border-brand-600"
                          >
                            {m.organization_name} ({m.role.replace('_', ' ')})
                            {m.is_deleted ? ' [deleted]' : ''}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-ink-muted">No workspace memberships</div>
                    )}
                  </div>

                  {/* Account Resolution Tools */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openModal({ type: 'force_reset', user: u })}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100"
                    >
                      <KeyRound className="h-3 w-3 text-brand-600" />
                      Force Password Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal({ type: 'update_email', user: u })}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100"
                    >
                      <Pencil className="h-3 w-3 text-brand-600" />
                      Fix Email
                    </button>
                    {!u.email_verified_at ? (
                      <button
                        type="button"
                        onClick={() => openModal({ type: 'verify_email', user: u })}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <MailCheck className="h-3 w-3" />
                        Verify Email
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openModal({ type: 'revoke_sessions', user: u })}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-slate-100"
                    >
                      <LogOut className="h-3 w-3" />
                      Sign Out All
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal({ type: 'toggle_suspend', user: u })}
                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Ban className="h-3 w-3" />
                      {u.suspended_at ? 'Unsuspend' : 'Suspend'}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-8 text-center text-xs text-ink-muted">No users match this search.</div>
        )}
      </div>

      {/* Audit-Logged Action Confirmation Modal */}
      {modal ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => {
            if (!actionMutation.isPending) setModal(null);
          }}
        >
          <form
            onSubmit={handleConfirm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-xl"
          >
            <div>
              <h2 className="text-base font-semibold text-ink">
                {modal.type === 'force_reset' && 'Force Password Reset'}
                {modal.type === 'verify_email' && 'Manually Verify Email'}
                {modal.type === 'update_email' && 'Correct Account Email'}
                {modal.type === 'revoke_sessions' && 'Revoke All Active Sessions'}
                {modal.type === 'toggle_suspend' &&
                  (modal.user.suspended_at ? 'Unsuspend User Account' : 'Suspend User Account')}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Target account: <strong className="text-ink">{modal.user.name}</strong> ({modal.user.email})
              </p>
            </div>

            {error ? (
              <div className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                {error}
              </div>
            ) : null}

            {modal.type === 'update_email' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted">
                    New Account Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={markVerified}
                    onChange={(e) => setMarkVerified(e.target.checked)}
                    className="rounded border-line"
                  />
                  Mark updated email as verified immediately
                </label>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-ink-muted">
                Audit Reason (Logged immutably) *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Verified customer request on ticket #TKT-2026-0008"
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={actionMutation.isPending}
                onClick={() => setModal(null)}
                className="min-h-9 rounded-md border border-line bg-canvas px-4 py-1.5 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionMutation.isPending}
                className="min-h-9 rounded-md bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {actionMutation.isPending ? 'Executing…' : 'Confirm Action'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}