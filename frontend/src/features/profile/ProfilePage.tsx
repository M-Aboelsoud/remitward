import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ImagePlus,
  KeyRound,
  MailCheck,
  PlusCircle,
  ShieldCheck,
  Trash2,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { apiClient, ORG_STORAGE_KEY } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { User } from '../../types/api';
import { useAuth } from '../auth/authContext';

function ProfileDetailsForm({
  profile,
  onSaved,
}: {
  profile: User;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(profile.name);
  const [jobTitle, setJobTitle] = useState(profile.job_title ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);


  const mutation = useMutation({
    mutationFn: async () => {
      await apiClient.patch('/profile', {
        name: name.trim(),
        job_title: jobTitle.trim() || null,
      });
    },
    onSuccess: async () => {
      setError(null);
      setNotice('Profile updated. Your teammates will see these details across this workspace.');
      await onSaved();
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    mutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex items-center gap-2">
        <UserIcon className="h-4 w-4 text-brand-600" />
        <div>
          <h2 className="text-sm font-semibold text-ink">Personal Details</h2>
          <p className="text-xs text-ink-muted">
            Visible only to members of your workspaces (never published on public URLs).
          </p>
        </div>
      </div>

      {notice ? (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Full Name *
          </label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Job Title / Department
          </label>
          <input
            type="text"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="e.g., Finance Controller, AR Manager"
            className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={mutation.isPending}
          className="inline-flex min-h-10 items-center rounded-md bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {mutation.isPending ? 'Saving…' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
}

export function ProfilePage() {
  const { activeOrganization, organizations, refreshSession } = useAuth();
  const navigate = useNavigate();

  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const [confirmLeaveOrgId, setConfirmLeaveOrgId] = useState<number | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdNotice, setPwdNotice] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

  // Create additional workspace state
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgCurrency, setNewOrgCurrency] = useState('USD');
  const [orgError, setOrgError] = useState<string | null>(null);

  const { data: profile, refetch } = useQuery({
    queryKey: ['my-profile'],
    queryFn: async () => {
      const res = await apiClient.get<{ profile: User }>('/profile');
      return res.data.profile;
    },
  });

  const syncAll = async () => {
    await refetch();
    await refreshSession();
  };

  const uploadAvatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('avatar', file);
      await apiClient.post('/profile/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: async () => {
      setAvatarError(null);
      await syncAll();
    },
    onError: (err) => setAvatarError(getApiErrorMessage(err)),
  });

  const deleteAvatarMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete('/profile/avatar');
    },
    onSuccess: async () => {
      setAvatarError(null);
      await syncAll();
    },
    onError: (err) => setAvatarError(getApiErrorMessage(err)),
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.put<{ message: string }>('/profile/password', {
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });
      return res.data.message;
    },
    onSuccess: (msg) => {
      setPwdError(null);
      setPwdNotice(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (err) => setPwdError(getApiErrorMessage(err)),
  });

  const resendVerifyMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ message: string }>('/auth/verification/resend');
      return res.data.message;
    },
    onSuccess: (msg) => setVerifyNotice(msg),
    onError: (err) => setVerifyNotice(getApiErrorMessage(err)),
  });

  const createOrgMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ organization: { id: number } }>('/organizations', {
        organization_name: newOrgName.trim(),
        default_currency: newOrgCurrency.trim().toUpperCase(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      return res.data.organization;
    },
    onSuccess: async (org) => {
      setOrgError(null);
      setNewOrgName('');
      localStorage.setItem(ORG_STORAGE_KEY, String(org.id));
      await refreshSession();
      navigate('/onboarding');
    },
    onError: (err) => setOrgError(getApiErrorMessage(err)),
  });

  const leaveOrgMutation = useMutation({
    mutationFn: async (organizationId: number) => {
      await apiClient.post(`/organizations/${organizationId}/leave`);
    },
    onSuccess: async (_data, leftOrgId) => {
      setOrgError(null);
      setConfirmLeaveOrgId(null);

      if (activeOrganization?.id === leftOrgId) {
        localStorage.removeItem(ORG_STORAGE_KEY);
        queryClient.clear();
      }

      await refreshSession();
    },
    onError: (err) => {
      setConfirmLeaveOrgId(null);
      setOrgError(getApiErrorMessage(err));
    },
  });

  const handleAvatarFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadAvatarMutation.mutate(file);
    }
    e.target.value = '';
  };

  if (!profile) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">
        Loading your profile…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">My Profile</h1>
        <p className="mt-0.5 text-sm text-ink-muted">
          Manage your internal identity, workspace memberships, and account security.
        </p>
      </div>

      {/* Identity & Avatar Overview Card */}
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.name}
              className="h-16 w-16 rounded-full border border-line object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">
              {profile.name.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div className="space-y-1">
            <div className="text-base font-semibold text-ink">{profile.name}</div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>{profile.email}</span>
              {profile.email_verified_at ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <MailCheck className="h-3 w-3" />
                  Verified
                </span>
              ) : (
                <button
                  type="button"
                  disabled={resendVerifyMutation.isPending}
                  onClick={() => resendVerifyMutation.mutate()}
                  className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                >
                  {resendVerifyMutation.isPending ? 'Sending…' : 'Unverified · Resend Link'}
                </button>
              )}
            </div>
            {activeOrganization ? (
              <div className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
                Active workspace: <strong className="text-ink">{activeOrganization.name}</strong> (
                <span className="capitalize">{activeOrganization.role.replace('_', ' ')}</span>)
              </div>
            ) : null}
            {verifyNotice ? <p className="text-xs font-medium text-emerald-700">{verifyNotice}</p> : null}
            {avatarError ? <p className="text-xs font-medium text-red-700">{avatarError}</p> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50">
            <ImagePlus className="h-3.5 w-3.5 text-brand-600" />
            {uploadAvatarMutation.isPending ? 'Uploading…' : 'Upload Photo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploadAvatarMutation.isPending}
              onChange={handleAvatarFile}
              className="sr-only"
            />
          </label>
          {profile.avatar_url ? (
            <button
              type="button"
              disabled={deleteAvatarMutation.isPending}
              onClick={() => deleteAvatarMutation.mutate()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          ) : null}
        </div>
      </section>

      <ProfileDetailsForm
        key={`${profile.id}-${profile.name}-${profile.job_title ?? ''}`}
        profile={profile}
        onSaved={syncAll}
      />

      {/* Password Security */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          passwordMutation.mutate();
        }}
        className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-brand-600" />
          <h2 className="text-sm font-semibold text-ink">Change Password</h2>
        </div>

        {pwdNotice ? (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{pwdNotice}</span>
          </div>
        ) : null}

        {pwdError ? (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{pwdError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Current Password *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              New Password *
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Confirm New Password *
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={passwordMutation.isPending}
            className="inline-flex min-h-10 items-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100 disabled:opacity-60"
          >
            {passwordMutation.isPending ? 'Updating…' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* Workspaces Membership + Create Additional Workspace */}
      <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-brand-600" />
          <div>
            <h2 className="text-sm font-semibold text-ink">Your Workspaces ({organizations.length})</h2>
            <p className="text-xs text-ink-muted">
              Manage multiple companies or entities from a single account.
            </p>
          </div>
        </div>

        {organizations.length > 0 ? (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {organizations.map((org) => (
              <li key={org.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{org.name}</span>
                  <span className="rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[11px] font-semibold capitalize text-ink-muted">
                    {org.role.replace('_', ' ')}
                  </span>
                </div>

                {confirmLeaveOrgId === org.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={leaveOrgMutation.isPending}
                      onClick={() => leaveOrgMutation.mutate(org.id)}
                      className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {leaveOrgMutation.isPending ? 'Leaving…' : 'Confirm Leave'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmLeaveOrgId(null)}
                      className="rounded border border-line bg-canvas px-2 py-1 text-[11px] font-semibold text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setOrgError(null);
                      setConfirmLeaveOrgId(org.id);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-line bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <LogOut className="h-3 w-3" />
                    Leave
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {orgError ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {orgError}
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createOrgMutation.mutate();
          }}
          className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-12"
        >
          <input
            type="text"
            required
            minLength={2}
            value={newOrgName}
            onChange={(e) => setNewOrgName(e.target.value)}
            placeholder="Create another workspace (e.g., Sister Entity WLL)"
            className="rounded-md border border-line px-3 py-2 text-xs text-ink focus:border-brand-600 focus:outline-none sm:col-span-7"
          />
          <input
            type="text"
            required
            maxLength={3}
            value={newOrgCurrency}
            onChange={(e) => setNewOrgCurrency(e.target.value.toUpperCase())}
            placeholder="USD"
            className="rounded-md border border-line px-3 py-2 font-mono text-xs uppercase text-ink focus:border-brand-600 focus:outline-none sm:col-span-2"
          />
          <button
            type="submit"
            disabled={createOrgMutation.isPending}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:col-span-3"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {createOrgMutation.isPending ? 'Creating…' : 'New Workspace'}
          </button>
        </form>
      </section>
    </div>
  );
}