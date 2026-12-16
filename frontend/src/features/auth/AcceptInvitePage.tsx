import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { apiClient, ORG_STORAGE_KEY, TOKEN_STORAGE_KEY } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { InvitationPreview, OrganizationRole } from '../../types/api';
import { useAuth } from './authContext';
import { SeoHead } from '../../components/seo/SeoHead';


function formatRoleLabel(role: OrganizationRole): string {
  const map: Record<OrganizationRole, string> = {
    owner: 'Owner',
    admin: 'Admin',
    finance: 'Finance',
    read_only: 'Read-Only',
  };
  return map[role] ?? role;
}

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, login, logout, refreshSession } = useAuth();
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const token = (searchParams.get('token') ?? '').trim();

  // New-account registration fields
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');

  // Existing-account sign-in field
  const [loginPassword, setLoginPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data: invitation,
    isLoading,
    isError,
    error: previewError,
  } = useQuery({
    queryKey: ['invitation-preview', token],
    queryFn: async () => {
      const res = await apiClient.get<{ invitation: InvitationPreview }>('/invitations/preview', {
        params: { token },
      });
      return res.data.invitation;
    },
    enabled: token.length >= 16,
    retry: false,
  });

  const handleAcceptAuthenticated = async () => {
    if (!invitation) return;
    setActionError(null);
    setSubmitting(true);

    try {
      const res = await apiClient.post<{ organization: { id: number } }>('/invitations/accept', {
        token,
      });
      localStorage.setItem(ORG_STORAGE_KEY, String(res.data.organization.id));
      await refreshSession();
      navigate('/dashboard');
    } catch (err) {
      setActionError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExistingUserSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!invitation) return;
    setActionError(null);
    setSubmitting(true);

    try {
      await login(invitation.email, loginPassword);
      const res = await apiClient.post<{ organization: { id: number } }>('/invitations/accept', {
        token,
      });
      localStorage.setItem(ORG_STORAGE_KEY, String(res.data.organization.id));
      await refreshSession();
      navigate('/dashboard');
    } catch (err) {
      setActionError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleNewUserSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!invitation) return;
    setActionError(null);
    setSubmitting(true);

    try {
      const res = await apiClient.post<{
        token: string;
        organization: { id: number };
      }>('/invitations/accept-new', {
        token,
        name: name.trim(),
        password,
        password_confirmation: passwordConfirmation,
        accepted_terms: acceptedTerms,
      });

      localStorage.setItem(TOKEN_STORAGE_KEY, res.data.token);
      localStorage.setItem(ORG_STORAGE_KEY, String(res.data.organization.id));
      await refreshSession();
      navigate('/dashboard');
    } catch (err) {
      setActionError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (token.length < 16) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-xs">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-ink">Missing Invitation Token</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            Please open the full invitation link shared by your workspace administrator.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-10 items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Back to RemitWard
          </Link>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-ink-muted shadow-xs">
          Verifying workspace invitation…
        </div>
      </div>
    );
  }

  if (isError || !invitation) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-xs">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-ink">Invitation Invalid or Expired</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            {getApiErrorMessage(previewError, 'This invitation link has expired or was already accepted.')}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Sign In
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-10 items-center justify-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const emailMatchesCurrentUser =
    isAuthenticated &&
    user !== null &&
    user.email.trim().toLowerCase() === invitation.email.trim().toLowerCase();

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:py-20">
      <SeoHead noIndex title="Accept Invitation"/>
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
        {/* Invitation Context Header */}
        <div className="border-b border-line pb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">
            <Building2 className="h-3.5 w-3.5" />
            Workspace Invitation
          </div>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-ink">
            Join {invitation.organization.name}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            You have been invited as{' '}
            <strong className="text-ink">{formatRoleLabel(invitation.role)}</strong> for{' '}
            <span className="font-medium text-ink">{invitation.email}</span>.
          </p>
        </div>

        {actionError ? (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        ) : null}

        {/* Case 1: Already Signed In */}
        {isAuthenticated && user ? (
          <div className="mt-5 space-y-4">
            {emailMatchesCurrentUser ? (
              <>
                <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    Signed in as <strong>{user.name}</strong> ({user.email}). Accept below to add{' '}
                    <strong>{invitation.organization.name}</strong> to your workspace switcher.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    void handleAcceptAuthenticated();
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                >
                  {submitting ? 'Joining workspace…' : `Accept & Open ${invitation.organization.name}`}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                  You are currently signed in as <strong>{user.email}</strong>, but this invitation was issued to{' '}
                  <strong>{invitation.email}</strong>. Sign out first to accept with the invited address.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                  }}
                  className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out &amp; Switch Account
                </button>
              </div>
            )}
          </div>
        ) : invitation.user_exists ? (
          /* Case 2: Existing RemitWard User (Signed Out) */
          <form
            onSubmit={(e) => {
              void handleExistingUserSubmit(e);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Invited Email
              </label>
              <input
                type="email"
                disabled
                value={invitation.email}
                className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink-muted"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Your RemitWard Password *
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your existing password"
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? 'Signing in & joining…' : 'Sign In & Accept Invitation'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        ) : (
          /* Case 3: New Colleague Creating Account */
          <form
            onSubmit={(e) => {
              void handleNewUserSubmit(e);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <span>Work Email (Locked to Invite)</span>
                <Lock className="h-3 w-3" />
              </label>
              <input
                type="email"
                disabled
                value={invitation.email}
                className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink-muted"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Your Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Sara Al-Mansoor"
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Create Password (Min 8 chars) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Confirm Password *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-muted">
              <input
                type="checkbox"
                required
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-600"
              />
              <span>
                I agree to the{' '}
                <Link to="/terms" target="_blank" className="font-semibold text-brand-700 hover:underline">
                  Terms of Service
                </Link>
                ,{' '}
                <Link to="/privacy" target="_blank" className="font-semibold text-brand-700 hover:underline">
                  Privacy Policy
                </Link>
                , and{' '}
                <Link to="/refund-policy" target="_blank" className="font-semibold text-brand-700 hover:underline">
                  Refund Policy
                </Link>
                .
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? 'Creating account…' : 'Create Account & Join Workspace'}
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Role-scoped access enforced immediately upon join
            </div>
          </form>
        )}
      </div>
    </div>
  );
}