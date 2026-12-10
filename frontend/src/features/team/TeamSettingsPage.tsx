import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Copy, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { OrganizationRole, TeamInvitation, TeamResponse } from '../../types/api';
import { useAuth } from '../auth/authContext';

const ROLES: { value: OrganizationRole; label: string; desc: string }[] = [
  { value: 'owner', label: 'Owner', desc: 'Full control, billing & deletion' },
  { value: 'admin', label: 'Admin', desc: 'Settings, team & collection rules' },
  { value: 'finance', label: 'Finance', desc: 'Invoices, payments & approvals' },
  { value: 'read_only', label: 'Read-Only', desc: 'View dashboards & audit logs' },
];

export function TeamSettingsPage() {
  const { activeOrganization, user } = useAuth();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrganizationRole>('finance');
  const [error, setError] = useState<string | null>(null);
  const [latestInvite, setLatestInvite] = useState<TeamInvitation | null>(null);
  const [copied, setCopied] = useState(false);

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
        email,
        role,
      });
      return res.data.invitation;
    },
    onSuccess: (invitation) => {
      setError(null);
      setEmail('');
      setLatestInvite(invitation);
      queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const roleMutation = useMutation({
    mutationFn: async ({ userId, nextRole }: { userId: number; nextRole: OrganizationRole }) => {
      await apiClient.patch(`/team/members/${userId}/role`, { role: nextRole });
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: async (userId: number) => {
      await apiClient.delete(`/team/members/${userId}`);
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['team', activeOrganization?.id] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">Team &amp; Access Control</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Assign least-privilege roles across owners, administrators, finance staff, and auditors.
        </p>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {inviteLink ? (
     <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
       <div className="min-w-0">
         <div className="text-sm font-semibold text-emerald-900">
           Invitation created for {latestInvite?.email}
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
        className="rounded-xl border border-line bg-surface p-5 shadow-xs"
      >
        <h2 className="text-sm font-semibold text-ink">Invite a Team Member</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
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
            {ROLES.filter((r) => activeOrganization?.role === 'owner' || r.value !== 'owner').map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={inviteMutation.isPending}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:col-span-3"
          >
            <Plus className="h-4 w-4" />
            Send Invite
          </button>
        </div>
      </form>

      {/* Members Table */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        <div className="border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">Active Members</h2>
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
                {data?.members.map((member) => (
                  <tr key={member.user_id}>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">
                        {member.name} {member.user_id === user?.id ? <span className="text-xs text-ink-muted">(You)</span> : null}
                      </div>
                      <div className="text-xs text-ink-muted">{member.email}</div>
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
                        {ROLES.map((r) => (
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
                        onClick={() => removeMutation.mutate(member.user_id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-red-50 hover:text-red-700"
                        title="Remove member"
                        aria-label={`Remove ${member.name ?? 'member'}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}