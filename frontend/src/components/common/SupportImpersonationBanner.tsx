import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, LogOut } from 'lucide-react';
import { useAuth } from '../../features/auth/authContext';

export function SupportImpersonationBanner() {
  const { impersonation, user, activeOrganization, exitImpersonation } = useAuth();
  const navigate = useNavigate();
  const [exiting, setExiting] = useState(false);

  if (!impersonation?.active) {
    return null;
  }

  const handleExit = async () => {
    setExiting(true);
    const restoredAdmin = await exitImpersonation();
    setExiting(false);
    navigate(restoredAdmin ? '/admin' : '/login', { replace: true });
  };

  return (
    <div className="sticky top-0 z-50 border-b border-rose-700 bg-rose-950 px-4 py-2.5 text-xs text-rose-50 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 shrink-0 text-rose-300" />
          <span>
            <strong className="font-semibold text-white">Read-Only Support Inspection Mode</strong> · Viewing{' '}
            <strong className="text-white">{activeOrganization?.name ?? 'Workspace'}</strong> as{' '}
            <span className="font-mono text-rose-200">{user?.email}</span>. All write actions are disabled.
          </span>
        </div>
        <button
          type="button"
          disabled={exiting}
          onClick={() => {
            void handleExit();
          }}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-white px-3 py-1 text-[11px] font-semibold text-rose-950 hover:bg-rose-100 disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" />
          {exiting ? 'Returning…' : 'Exit Inspection & Return to Admin'}
        </button>
      </div>
    </div>
  );
}