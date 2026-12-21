import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { getApiErrorMessage } from '../../api/errors';
import { useAuth } from './authContext';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { SeoHead } from '../../components/seo/SeoHead';

const CURRENCIES = ['USD', 'QAR', 'EUR', 'GBP', 'AED', 'SAR'];

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await register({
        name,
        email,
        organization_name: organizationName,
        default_currency: defaultCurrency,
        timezone,
        password,
        password_confirmation: passwordConfirmation,
        accepted_terms: acceptedTerms,
      });
      navigate('/onboarding');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to create workspace.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-canvas px-4 py-10 sm:px-6">
      <SeoHead noIndex title="Create Account" />
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-4 flex justify-start">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>

        <div className="mb-6 flex flex-col items-center justify-center gap-2 text-center">
          <Link to="/" aria-label="RemitWard Home" className="inline-flex items-center">
            <BrandLogo showWordmark size="lg" />
          </Link>
        </div>

        <div className="rounded-xl border border-line bg-surface p-6 shadow-xs sm:p-8">
          <h2 className="text-lg font-semibold text-ink">Create your business workspace</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Starts on Starter with full multi-user RBAC and guided self-onboarding.
          </p>

          {error ? (
            <div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Work Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="reg-org" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Company Name
                </label>
                <input
                  id="reg-org"
                  type="text"
                  required
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="Northstar Digital LLC"
                  className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-currency" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Base Currency
                </label>
                <select
                  id="reg-currency"
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink focus:border-brand-600 focus:outline-none"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-pass" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Password (8+ chars)
                </label>
                <input
                  id="reg-pass"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-pass-confirm" className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Confirm Password
                </label>
                <input
                  id="reg-pass-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
                />
              </div>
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
              className="flex min-h-11 w-full items-center justify-center rounded-md bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? 'Provisioning workspace…' : 'Launch workspace'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-ink-muted">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}