import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { OnboardingStateResponse, OnboardingStepKey, OrganizationDetail } from '../../types/api';
import { useAuth } from '../auth/authContext';

const BUSINESS_TYPES = [
  'Digital Agency',
  'IT Consultancy',
  'Software Development',
  'Accounting / Advisory',
  'B2B Services',
  'Commercial / Distribution',
];

const DEFAULT_CADENCE = [
  { offset: '-7 days', label: 'Pre-due courtesy reminder', tone: 'Friendly' },
  { offset: 'Due date', label: 'Payment due notice', tone: 'Professional' },
  { offset: '+3 days', label: 'First overdue follow-up', tone: 'Professional' },
  { offset: '+7 days', label: 'Second overdue follow-up', tone: 'Firm' },
  { offset: '+14 days', label: 'Escalation review flag', tone: 'Escalation' },
];

interface ProfileFormProps {
  organization: OrganizationDetail;
  submitting: boolean;
  onSubmit: (payload: Record<string, string>) => void;
}

function CompanyProfileForm({ organization, submitting, onSubmit }: ProfileFormProps) {
  const [name, setName] = useState(organization.name);
  const [businessType, setBusinessType] = useState(organization.business_type ?? 'Digital Agency');
  const [country, setCountry] = useState(organization.country ?? 'QA');
  const [defaultCurrency, setDefaultCurrency] = useState(organization.default_currency ?? 'USD');
  const [timezone, setTimezone] = useState(organization.timezone ?? 'UTC');
  const [senderName, setSenderName] = useState(organization.sender_name ?? `${organization.name} Billing`);
  const [replyToEmail, setReplyToEmail] = useState(organization.reply_to_email ?? '');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      step: 'company_profile',
      action: 'complete',
      name,
      business_type: businessType,
      country: country.toUpperCase(),
      default_currency: defaultCurrency.toUpperCase(),
      timezone,
      sender_name: senderName,
      reply_to_email: replyToEmail,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Legal / Operating Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Business Segment</label>
          <select
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
          >
            {BUSINESS_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Country (ISO-2)</label>
          <input
            type="text"
            maxLength={2}
            required
            value={country}
            onChange={(e) => setCountry(e.target.value.toUpperCase())}
            placeholder="QA"
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 font-mono text-sm uppercase text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Reporting Currency</label>
          <input
            type="text"
            maxLength={3}
            required
            value={defaultCurrency}
            onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())}
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 font-mono text-sm uppercase text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Business Timezone</label>
          <input
            type="text"
            required
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Outbound Sender Name</label>
          <input
            type="text"
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">Reply-To Billing Email</label>
          <input
            type="email"
            required
            value={replyToEmail}
            onChange={(e) => setReplyToEmail(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-line px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {submitting ? 'Saving profile…' : 'Save & Continue'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshSession } = useAuth();
  const [selectedStep, setSelectedStep] = useState<OnboardingStepKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['onboarding-state'],
    queryFn: async () => {
      const res = await apiClient.get<OnboardingStateResponse>('/onboarding/state');
      return res.data;
    },
  });

  const stepMutation = useMutation({
    mutationFn: async (payload: Record<string, string>) => {
      const res = await apiClient.patch<OnboardingStateResponse>('/onboarding/step', payload);
      return res.data;
    },
    onSuccess: async (updated) => {
      setError(null);
      queryClient.setQueryData(['onboarding-state'], updated);
      await refreshSession();

      if (updated.onboarding.current_step === 'completed') {
        navigate('/dashboard');
      } else {
        setSelectedStep(updated.onboarding.current_step);
      }
    },
    onError: (err) => {
      setError(getApiErrorMessage(err));
    },
  });

  if (isLoading || !data) {
    return (
      <div className="rounded-xl border border-line bg-surface p-8 text-sm text-ink-muted">
        Loading workspace setup…
      </div>
    );
  }

  const activeStep: OnboardingStepKey =
    selectedStep ??
    (data.onboarding.current_step === 'completed' ? 'company_profile' : data.onboarding.current_step);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Self-Guided Onboarding
          </span>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Configure your financial operations workspace
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Complete Step 1 to lock your currency and timezone defaults. Optional steps can be skipped anytime.
          </p>
        </div>
      </div>

      {/* Responsive Stepper Rail */}
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.onboarding.steps.map((step, index) => {
          const isCurrent = activeStep === step.key;
          return (
            <li key={step.key}>
              <button
                type="button"
                onClick={() => setSelectedStep(step.key)}
                className={[
                  'flex w-full items-start gap-3 rounded-lg border p-3.5 text-left transition-colors',
                  isCurrent
                    ? 'border-brand-600 bg-brand-50/50'
                    : 'border-line bg-surface hover:border-slate-300',
                ].join(' ')}
              >
                <span
                  className={[
                    'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    step.completed
                      ? 'bg-emerald-600 text-white'
                      : isCurrent
                        ? 'bg-brand-600 text-white'
                        : 'border border-line bg-canvas text-ink-muted',
                  ].join(' ')}
                >
                  {step.completed ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink">{step.label}</div>
                  <div className="text-xs text-ink-muted">{step.required ? 'Required' : 'Optional'}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Active Step Panel */}
      <div className="rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
        {activeStep === 'company_profile' ? (
          <div>
            <h2 className="text-base font-semibold text-ink">1. Company Profile &amp; Financial Defaults</h2>
            <p className="mt-1 mb-5 text-sm text-ink-muted">
              Used for invoice aging calculations, timezone-aware send windows, and reply-to routing.
            </p>
            <CompanyProfileForm
              key={`${data.organization.id}-${data.organization.timezone}-${data.organization.default_currency}`}
              organization={data.organization}
              submitting={stepMutation.isPending}
              onSubmit={(payload) => stepMutation.mutate(payload)}
            />
          </div>
        ) : null}

        {activeStep === 'data_ingest' ? (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-ink">2. Bring Your Invoices or Explore Sample Data</h2>
              <p className="mt-1 text-sm text-ink-muted">
                No accounting plugin required to start. Upload any invoice CSV or test safely with isolated sample data (live CSV uploader &amp; sandbox seeding unlock in Milestone 2).
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-line bg-canvas p-4">
                <h3 className="text-sm font-semibold text-ink">CSV Invoice Import</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Map columns visually, preview validation warnings before committing, and roll back any batch atomically.
                </p>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-4">
                <h3 className="text-sm font-semibold text-ink">Isolated Sample Workspace</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Test aging buckets, payment promises, and AI drafts safely—sample records are hard-blocked from ever emailing real addresses.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={stepMutation.isPending}
                onClick={() => stepMutation.mutate({ step: 'data_ingest', action: 'skip' })}
                className="min-h-11 rounded-md border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                Skip for now
              </button>
              <button
                type="button"
                disabled={stepMutation.isPending}
                onClick={() => stepMutation.mutate({ step: 'data_ingest', action: 'complete' })}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Continue to Collection Policy
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        {activeStep === 'collection_policy' ? (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-ink">3. Smart B2B Collection Cadence</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Every workspace starts with a conservative, human-approved schedule. Messages automatically halt the second an invoice is paid, disputed, or covered by an active promise.
              </p>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-4 py-2.5">Timing</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Tone</th>
                    <th className="px-4 py-2.5">Guardrail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {DEFAULT_CADENCE.map((row) => (
                    <tr key={row.offset}>
                      <td className="whitespace-nowrap px-4 py-2.5 font-financial font-medium text-ink">{row.offset}</td>
                      <td className="px-4 py-2.5 text-ink">{row.label}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-muted">{row.tone}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs font-medium text-emerald-700">Human approval</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={stepMutation.isPending}
                onClick={() => stepMutation.mutate({ step: 'collection_policy', action: 'skip' })}
                className="min-h-11 rounded-md border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50"
              >
                Skip for now
              </button>
              <button
                type="button"
                disabled={stepMutation.isPending}
                onClick={() => stepMutation.mutate({ step: 'collection_policy', action: 'complete' })}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Keep Smart Defaults
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}

        {activeStep === 'first_approval' ? (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-ink">4. How the Approval Queue Protects Client Relationships</h2>
              <p className="mt-1 text-sm text-ink-muted">
                RemitWard prepares context-aware follow-ups, but nothing leaves your account without your 1-click sign-off—and every financial calculation stays strictly deterministic.
              </p>
            </div>

            <div className="rounded-lg border border-line bg-canvas p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div>
                  <span className="font-financial text-xs font-semibold text-brand-700">INV-2026-0142</span>
                  <span className="mx-2 text-slate-300">|</span>
                  <span className="text-sm font-semibold text-ink">Acme Industrial Services</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-financial text-sm font-semibold text-ink">
                    {data.organization.default_currency} 4,850.00
                  </span>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    7 days overdue
                  </span>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                From the live queue, you can <strong>Approve &amp; Send</strong>, click <strong>Already Paid / Skip</strong> to reconcile instantly, or <strong>Flag Dispute</strong> to freeze all automated nudges immediately.
              </p>
              <div className="mt-3 flex items-center gap-2 text-xs font-medium text-emerald-700">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Every approval, edit, and suppression is logged in your immutable Audit Trail.</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={stepMutation.isPending}
                onClick={() => stepMutation.mutate({ step: 'completed', action: 'complete' })}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Finish Setup &amp; Open Command Center
                <CheckCircle2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}