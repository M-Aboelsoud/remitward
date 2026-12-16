import { useState } from 'react';
import { CheckCircle2, MailWarning } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { useAuth } from '../../features/auth/authContext';

export function EmailVerificationBanner() {
  const { user, impersonation } = useAuth();
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user || user.email_verified_at || impersonation?.active) {
    return null;
  }

  const handleResend = async () => {
    setError(null);
    setSending(true);
    try {
      const res = await apiClient.post<{ message: string }>('/auth/verification/resend');
      setNotice(res.data.message);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {notice ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <MailWarning className="h-4 w-4 shrink-0 text-amber-700" />
          )}
          <span>
            {notice ?? (
              <>
                Please verify <strong>{user.email}</strong> to secure your account and enable live external email dispatch.
              </>
            )}
          </span>
          {error ? <span className="font-semibold text-red-700">({error})</span> : null}
        </div>
        <button
          type="button"
          disabled={sending}
          onClick={() => {
            void handleResend();
          }}
          className="rounded-md border border-amber-300 bg-white px-3 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
        >
          {sending ? 'Sending…' : 'Resend Verification Link'}
        </button>
      </div>
    </div>
  );
}