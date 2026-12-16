import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { useAuth } from './authContext';
import { SeoHead } from '../../components/seo/SeoHead';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const { isAuthenticated, refreshSession } = useAuth();

  const id = searchParams.get('id') ?? '';
  const expires = searchParams.get('expires') ?? '';
  const signature = searchParams.get('signature') ?? '';
  const hasParams = /^\d+$/.test(id) && /^\d+$/.test(expires) && signature.length === 64;

  const { data, isPending, isError, error } = useQuery({
    queryKey: ['verify-email', id, expires, signature],
    queryFn: async () => {
      const res = await apiClient.post<{ message: string }>('/auth/verify-email', {
        id: Number(id),
        expires: Number(expires),
        signature,
      });
      if (isAuthenticated) {
        await refreshSession();
      }
      return res.data.message;
    },
    enabled: hasParams,
    retry: false,
    staleTime: Infinity,
  });

  if (!hasParams) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-xs">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-ink">Invalid Verification Link</h1>
          <p className="mt-1.5 text-xs text-ink-muted">
            This email confirmation URL is incomplete. Request a fresh link from your profile settings.
          </p>
          <Link
            to={isAuthenticated ? '/profile' : '/login'}
            className="mt-5 inline-flex min-h-10 items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
          >
            {isAuthenticated ? 'Go to My Profile' : 'Sign In'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <SeoHead noIndex title="Verify Email"/>
      <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-xs sm:p-8">
        {isPending ? (
          <p className="text-sm text-ink-muted">Confirming your email address…</p>
        ) : isError ? (
          <>
            <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
            <h1 className="mt-3 text-lg font-bold text-ink">Verification Failed</h1>
            <p className="mt-1.5 text-xs text-ink-muted">
              {getApiErrorMessage(error, 'This verification link is invalid or has expired.')}
            </p>
            <Link
              to={isAuthenticated ? '/profile' : '/login'}
              className="mt-5 inline-flex min-h-10 items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {isAuthenticated ? 'Resend from My Profile' : 'Sign In'}
            </Link>
          </>
        ) : (
          <>
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
            <h1 className="mt-3 text-lg font-bold text-ink">Email Verified</h1>
            <p className="mt-1.5 text-xs text-ink-muted">{data}</p>
            <Link
              to={isAuthenticated ? '/dashboard' : '/login'}
              className="mt-5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              {isAuthenticated ? 'Continue to Command Center' : 'Sign In'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        )}
      </div>
    </div>
  );
}