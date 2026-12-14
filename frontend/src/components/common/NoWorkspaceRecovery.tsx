import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Building2, LogOut, PlusCircle } from 'lucide-react';
import { apiClient, ORG_STORAGE_KEY } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { useAuth } from '../../features/auth/authContext';

export function NoWorkspaceRecovery() {
  const { user, refreshSession, logout } = useAuth();
  const navigate = useNavigate();

  const [orgName, setOrgName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiClient.post<{ organization: { id: number } }>('/organizations', {
        organization_name: orgName.trim(),
        default_currency: currency.trim().toUpperCase(),
        timezone: timezone.trim(),
      });
      localStorage.setItem(ORG_STORAGE_KEY, String(res.data.organization.id));
      await refreshSession();
      navigate('/onboarding');
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Building2 className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-ink">
          You currently have no active workspaces
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          Signed in as <strong className="text-ink">{user?.email}</strong>. You may have been removed from a previous organization or have not created one yet. Ask your team administrator for a new invite link, or launch your own workspace below.
        </p>

        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <form
          onSubmit={(e) => {
            void handleCreate(e);
          }}
          className="mt-5 space-y-4 border-t border-line pt-5"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              New Company / Workspace Name *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g., Horizon Advisory LLC"
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Base Currency *
              </label>
              <input
                type="text"
                required
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 font-mono text-sm uppercase text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Timezone *
              </label>
              <input
                type="text"
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-canvas px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {submitting ? 'Creating workspace…' : 'Create New Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}