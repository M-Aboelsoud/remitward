import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { apiClient, ORG_STORAGE_KEY } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type {
  OrganizationRole,
  RoleMatrixEntry,
  TeamInvitation,
  TeamMember,
  TeamResponse,
} from '../../types/api';
import { useAuth } from '../auth/authContext';

const ROLES: { value: OrganizationRole; label: string; desc: string }[] = [
  { value: 'owner', label: 'Owner', desc: 'Full workspace control, billing & deletion' },
  { value: 'admin', label: 'Admin', desc: 'Settings, team access, cadence rules & finance ops' },
  { value: 'finance', label: 'Finance', desc: 'Invoices, CSV imports, payments, disputes & AI approvals' },
  { value: 'read_only', label: 'Read-Only', desc: 'View dashboards, statements & audit logs only' },
];

export function TeamSettingsPage() {
  const { activeOrganization, user, refreshSession } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrganizationRole>('finance');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [latestInvite, setLatestInvite] = useState<TeamInvitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<TeamMember | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['team', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<TeamResponse>('/team');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ invitation: TeamInvitation }>('/team/invitations', {
        email: email.trim(),
        role,
      });
      return res.data.invitation;
    },
    onSuccess: (invitation) => {
      setError(null);
      setNotice(null);
      setEmail('');
      setLatestInvite(invitation);
      void queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const resendInviteMutation = useMutation({
    mutationFn: async (invitationId: number) => {
      const res = await apiClient.post<{ invitation: TeamInvitation }>(
        `/team/invitations/${invitationId}/resend`
      );
      return res.data.invitation;
    },
    onSuccess: (invitation) => {
      setError(null);
      setLatestInvite(invitation);
      setNotice(`Invitation link refreshed and resent to ${invitation.email}.`);
      void queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const revokeInviteMutation = useMutation({
    mutationFn: async (invitationId: number) => {
      await apiClient.delete(`/team/invitations/${invitationId}`);
    },
    onSuccess: () => {
      setError(null);
      setNotice('Pending invitation revoked and team seat freed.');
      void queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const roleMutation = useMutation({
    mutationFn: async ({ userId, nextRole }: { userId: number; nextRole: OrganizationRole }) => {
      await apiClient.patch(`/team/members/${userId}/role`, { role: nextRole });
    },
    onSuccess: () => {
      setError(null);
      setNotice('Member role updated.');
      void queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiClient.delete(`/team/members/${userId}`);
    },
    onSuccess: async (_data, removedUserId) => {
      setError(null);
      setMemberToRemove(null);

      if (removedUserId === user?.id) {
        localStorage.removeItem(ORG_STORAGE_KEY);
        queryClient.clear();
        await refreshSession();
        navigate('/dashboard', { replace: true });
        return;
      }

      setNotice('Team member removed from workspace.');
      void queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => {
      setMemberToRemove(null);
      setError(getApiErrorMessage(err));
    },
  });

  const handleInvite = (e: FormEvent) => {
    e.preventDefault();
    inviteMutation.mutate();
  };

  const inviteLink =
    latestInvite?.invite_url ??
    (latestInvite?.invite_token
      ? `${window.location.origin}/accept-invite?token=${latestInvite.invite_token}`
      : null);

  const handleCopyInviteLink = async () => {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectedRoleMatrix: RoleMatrixEntry | undefined = data?.roles_matrix?.find(
    (entry) => entry.role === role
  );

  const selectedRoleFallback = ROLES.find((r) => r.value === role);
  const pendingInvitations = data?.invitations ?? [];
  const rolesMatrix = data?.roles_matrix ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          Team &amp; Access Control
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Assign least-privilege roles across owners, administrators, finance operators, and auditors.
        </p>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      ) : null}

      {inviteLink ? (
        <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-emerald-900">
              Shareable invitation ready for {latestInvite?.email}
            </div>
            <p className="mt-0.5 truncate font-mono text-xs text-emerald-800">{inviteLink}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleCopyInviteLink();
            }}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Link' : 'Copy Invite Link'}
          </button>
        </div>
      ) : null}

      {/* Invite Form */}
      <form
        onSubmit={handleInvite}
        className="space-y-3 rounded-xl border border-line bg-surface p-5 shadow-xs"
      >
        <h2 className="text-sm font-semibold text-ink">Invite a Team Member</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="colleague@company.com"
            className="rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none sm:col-span-6"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as OrganizationRole)}
            className="rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none sm:col-span-3"
          >
            {ROLES.filter((r) => activeOrganization?.role === 'owner' || r.value !== 'owner').map(
              (r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              )
            )}
          </select>
          <button
            type="submit"
            disabled={inviteMutation.isPending}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:col-span-3"
          >
            <Plus className="h-4 w-4" />
            {inviteMutation.isPending ? 'Inviting…' : 'Send Invite'}
          </button>
        </div>
        <p className="text-xs text-ink-muted">
          <strong className="text-ink">
            {selectedRoleMatrix?.label ?? selectedRoleFallback?.label}:
          </strong>{' '}
          {selectedRoleMatrix?.description ?? selectedRoleFallback?.desc}
        </p>
      </form>

      {/* Pending Invitations */}
      {pendingInvitations.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-brand-600" />
              <h2 className="text-sm font-semibold text-ink">
                Pending Invitations ({pendingInvitations.length})
              </h2>
            </div>
            <span className="text-xs text-ink-muted">
              Pending invites count toward your plan seat limit until accepted or revoked
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-line text-left text-xs sm:text-sm">
              <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-5 py-3">Invited Email</th>
                  <th className="px-5 py-3">Assigned Role</th>
                  <th className="px-5 py-3">Expires</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pendingInvitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-5 py-3 font-medium text-ink">{inv.email}</td>
                    <td className="px-5 py-3">
                      <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 text-xs font-semibold capitalize text-ink">
                        {inv.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-financial text-xs text-ink-muted">
                      {inv.expires_at.slice(0, 10)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={resendInviteMutation.isPending}
                          onClick={() => resendInviteMutation.mutate(inv.id)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Resend Link
                        </button>
                        <button
                          type="button"
                          disabled={revokeInviteMutation.isPending}
                          onClick={() => revokeInviteMutation.mutate(inv.id)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                        >
                          <X className="h-3 w-3" />
                          Revoke
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Active Members Table */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">
            Active Members ({data?.members.length ?? 0})
          </h2>
        </div>
        {isLoading ? (
          <div className="p-5 text-sm text-ink-muted">Loading team…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-line text-left text-sm">
              <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data?.members.map((member) => {
                  const initials = (member.name ?? member.email ?? 'U').slice(0, 2).toUpperCase();
                  return (
                    <tr key={member.user_id}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {member.avatar_url ? (
                            <img
                              src={member.avatar_url}
                              alt={member.name ?? 'Team member'}
                              className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                              {initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-ink">
                              {member.name}{' '}
                              {member.user_id === user?.id ? (
                                <span className="text-xs text-ink-muted">(You)</span>
                              ) : null}
                            </div>
                            <div className="truncate text-xs text-ink-muted">
                              {member.job_title ? `${member.job_title} · ` : ''}
                              {member.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <select
                          value={member.role}
                          disabled={roleMutation.isPending}
                          onChange={(e) =>
                            roleMutation.mutate({
                              userId: member.user_id,
                              nextRole: e.target.value as OrganizationRole,
                            })
                          }
                          className="rounded-md border border-line bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
                        >
                          {ROLES.filter(
                            (r) =>
                              activeOrganization?.role === 'owner' ||
                              r.value !== 'owner' ||
                              member.role === 'owner'
                          ).map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={removeMutation.isPending}
                          onClick={() => setMemberToRemove(member)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-red-50 hover:text-red-700"
                          title="Remove member"
                          aria-label={`Remove ${member.name ?? 'member'}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role Permissions Reference Matrix */}
      {rolesMatrix.length > 0 ? (
        <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-brand-600" />
            <div>
              <h2 className="text-sm font-semibold text-ink">Role Permissions Reference</h2>
              <p className="text-xs text-ink-muted">
                Exact capabilities enforced by the API for each workspace role.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rolesMatrix.map((entry) => (
              <div
                key={entry.role}
                className="flex flex-col justify-between rounded-lg border border-line bg-canvas p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">{entry.label}</h3>
                    <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                      {entry.permissions.length} capabilities
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{entry.description}</p>
                  <ul className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs text-ink">
                    {entry.permissions.map((perm) => (
                      <li key={perm.code} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{perm.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

     
  {/* Remove Member Confirmation Modal */}
  {memberToRemove ? (
    (() => {
      const isLeavingSelf = memberToRemove.user_id === user?.id;

      return (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-member-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => {
            if (!removeMutation.isPending) setMemberToRemove(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>

              <div>
                <h2
                  id="remove-member-title"
                  className="text-base font-semibold text-ink"
                >
                  {isLeavingSelf ? 'Leave workspace?' : 'Remove team member?'}
                </h2>

                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  You are about to revoke workspace access for{' '}
                  <strong className="text-ink">
                    {memberToRemove.name ?? memberToRemove.email}
                  </strong>{' '}
                  ({memberToRemove.email}). Historical audit log entries and
                  recorded payments will remain intact.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={removeMutation.isPending}
                onClick={() => setMemberToRemove(null)}
                className="inline-flex min-h-10 items-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={removeMutation.isPending}
                onClick={() => removeMutation.mutate(memberToRemove.user_id)}
                className="inline-flex min-h-10 items-center rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {removeMutation.isPending
                  ? isLeavingSelf ? 'Leaving…' : 'Removing…'
                  : isLeavingSelf ? 'Confirm Leave' : 'Confirm Removal'}
              </button>
            </div>
          </div>
        </div>
      );
    })()
  ) : null}

    </div>
  );
}