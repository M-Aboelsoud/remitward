import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/authContext';

const PLANS = [
  {
    name: 'Starter',
    price: '$0',
    period: 'forever',
    tagline: 'For solo founders and small agencies getting off manual spreadsheets.',
    featured: false,
    cta: 'Start Free',
    limits: [
      'Up to 50 active unpaid invoices',
      '150 AI drafting & reply-triage credits / mo',
      'Up to 2 team members with RBAC',
      'Smart CSV importer with atomic rollback',
      'Printable Customer Statements & AR Aging CSV',
      'Full immutable audit log',
    ],
  },
  {
    name: 'Growth',
    price: '$49',
    period: 'per month',
    tagline: 'For growing B2B service firms and consultancies with active weekly billing.',
    featured: true,
    cta: 'Start with Growth',
    limits: [
      'Up to 500 active unpaid invoices',
      '1,500 AI drafting & reply-triage credits / mo',
      'Up to 10 team members (Owner, Admin, Finance, Read-Only)',
      'Custom multi-stage collection cadence rules',
      'Automated payment promise & dispute guardrails',
      'Custom workspace branding, logo & IBAN injection',
    ],
  },
  {
    name: 'Scale',
    price: '$149',
    period: 'per month',
    tagline: 'For high-volume distributors, multi-entity operators, and finance teams.',
    featured: false,
    cta: 'Start with Scale',
    limits: [
      'Up to 2,500 active unpaid invoices',
      '6,000 AI drafting & reply-triage credits / mo',
      'Up to 30 team members across entities',
      'Multi-currency exposure tracking & aging analytics',
      'Signed delivery, bounce & complaint webhook tracking',
      'Priority onboarding & custom entitlement overrides',
    ],
  },
];

const FAQS = [
  {
    q: 'What counts toward the active invoice limit?',
    a: 'Only open, partially paid, overdue, or disputed invoices count toward your active cap. Settled (paid), draft, cancelled, and sample sandbox invoices never consume your plan quota.',
  },
  {
    q: 'Can RemitWard ever send an email without our approval?',
    a: 'No. By default every cadence rule requires explicit human approval in the Approval Inbox, and sample sandbox accounts are hard-blocked at the server level from ever dispatching external email.',
  },
  {
    q: 'How are AI credits consumed?',
    a: 'Generating a tone-calibrated collection draft or classifying an incoming customer reply uses 1 AI credit. Editing an existing draft manually uses zero credits.',
  },
  {
    q: 'Do we need QuickBooks, Xero, or an ERP to use RemitWard?',
    a: 'No. You can import invoices from any CSV export in seconds or enter receivables directly—making RemitWard ideal for bespoke billing workflows and custom internal ERPs.',
  },
];

export function PricingPage() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            Transparent SME Pricing
          </span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Start free. Scale as your receivables grow.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            Every plan includes exact decimal ledger math, hard suppression guardrails, printable customer statements, and an immutable audit trail.
          </p>
        </div>

        {/* Plan Cards */}
        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-2xl border p-6 shadow-xs sm:p-8 ${
                plan.featured
                  ? 'border-brand-600 bg-surface ring-1 ring-brand-600'
                  : 'border-line bg-surface'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-ink">{plan.name}</h2>
                  {plan.featured ? (
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                      Most Popular
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-financial text-3xl font-bold text-ink">{plan.price}</span>
                  <span className="text-xs text-ink-muted">/ {plan.period}</span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{plan.tagline}</p>

                <ul className="mt-6 space-y-3 border-t border-line pt-6 text-xs text-ink">
                  {plan.limits.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={isSignedIn ? '/billing' : '/register'}
                className={`mt-8 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                  plan.featured
                    ? 'bg-brand-600 text-white hover:bg-brand-700'
                    : 'border border-line bg-canvas text-ink hover:bg-slate-100'
                }`}
              >
                {isSignedIn ? 'Manage Plan in Billing' : plan.cta}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>

        {/* FAQ Section */}
        <div className="mx-auto mt-16 max-w-4xl">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700">
            <ShieldCheck className="h-4 w-4" />
            Common Questions
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {FAQS.map((faq) => (
              <div key={faq.q} className="rounded-xl border border-line bg-surface p-5">
                <h3 className="text-sm font-semibold text-ink">{faq.q}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}