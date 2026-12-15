import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, AlertTriangle, Trash2 } from 'lucide-react';
import { apiClient, ORG_STORAGE_KEY } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { useAuth, useCan } from '../auth/authContext';

export function WorkspaceDangerZone() {
  const { activeOrganization, refreshSession } = useAuth();
  const canDeleteWorkspace = useCan('org.delete');
  const navigate = useNavigate();

  const [modalOpen, setModalOpen] = useState(false);
  const [confirmationName, setConfirmationName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete('/settings/workspace', {
        data: {
          confirmation_name: confirmationName.trim(),
          password,
        },
      });
    },
    onSuccess: async () => {
      setError(null);
      setModalOpen(false);
      localStorage.removeItem(ORG_STORAGE_KEY);
      await refreshSession();
      navigate('/dashboard');
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  if (!canDeleteWorkspace || !activeOrganization) {
    return null;
  }

  const nameMatches = confirmationName.trim() === activeOrganization.name;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!nameMatches) return;
    deleteMutation.mutate();
  };

  return (
    <>
      <section className="rounded-xl border border-red-200 bg-red-50/40 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
              <AlertTriangle className="h-4 w-4 text-red-600" />
              Danger Zone — Close Workspace
            </div>
            <p className="mt-1 text-xs leading-relaxed text-red-800/90">
              Closing <strong>{activeOrganization.name}</strong> cancels pending collection drafts, revokes open invitations, and soft-deletes this workspace with a 30-day administrative recovery window. Active paid subscriptions must be cancelled in Billing &amp; Plans first.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirmationName('');
              setPassword('');
              setModalOpen(true);
            }}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Close Workspace
          </button>
        </div>
      </section>

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-workspace-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => {
            if (!deleteMutation.isPending) setModalOpen(false);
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
                <h2 id="close-workspace-title" className="text-base font-semibold text-ink">
                  Close {activeOrganization.name}?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  All teammates will lose access immediately. Records remain recoverable by platform administrators for 30 days before permanent purge.
                </p>
              </div>
            </div>

            {error ? (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Type <strong className="font-mono text-ink">{activeOrganization.name}</strong> to confirm
                </label>
                <input
                  type="text"
                  required
                  value={confirmationName}
                  onChange={(e) => setConfirmationName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-red-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted">
                  Your Account Password *
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-red-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={() => setModalOpen(false)}
                  className="inline-flex min-h-10 items-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!nameMatches || !password || deleteMutation.isPending}
                  className="inline-flex min-h-10 items-center rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {deleteMutation.isPending ? 'Closing…' : 'Confirm Close Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}