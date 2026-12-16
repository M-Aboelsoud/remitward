import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/authContext';
import { SeoHead } from '../../components/seo/SeoHead';

const PLANS = [
  {
    name: 'Starter',
    price: '$0',
    period: 'forever',
    tagline: 'Test the complete approval loop on live accounts before scaling up.',
    featured: false,
    cta: 'Start Free',
    limits: [
      'Up to 10 active unpaid invoices',
      '50 AI drafting & reply-triage credits / mo',
      'Up to 2 team members with 4-tier RBAC',
      'Smart CSV importer with atomic rollback',
      'Printable Customer Statements & AR Aging CSV',
      'Full immutable audit log',
    ],
  },
  {
    name: 'Growth',
    price: '$99',
    period: 'per month',
    tagline: 'For growing B2B agencies and consultancies with recurring monthly billing.',
    featured: true,
    cta: 'Choose Growth',
    limits: [
      'Up to 200 active unpaid invoices',
      '600 AI drafting & reply-triage credits / mo',
      'Up to 5 team members with 4-tier RBAC',
      'Custom sending domain & workspace branding',
      'Custom multi-stage cadence & promise guardrails',
      'Priority email support',
    ],
  },
  {
    name: 'Pro',
    price: '$199',
    period: 'per month',
    tagline: 'For active finance departments managing high-volume receivables.',
    featured: false,
    cta: 'Choose Pro',
    limits: [
      'Up to 750 active unpaid invoices',
      '2,500 AI drafting & reply-triage credits / mo',
      'Up to 15 team members',
      'Custom sending domain & API access',
      'Signed delivery, bounce & complaint webhook tracking',
      'Multi-currency exposure & aging analytics',
    ],
  },
  {
    name: 'Managed',
    price: '$299',
    period: 'per month',
    tagline: 'For multi-entity commercial operators and high-throughput billing teams.',
    featured: false,
    cta: 'Choose Managed',
    limits: [
      'Up to 1,500 active unpaid invoices',
      '5,000 AI drafting & reply-triage credits / mo',
      'Up to 25 team members',
      'Dedicated onboarding & cadence calibration',
      'Custom sending domain & full API access',
      'Custom entitlement override readiness',
    ],
  },
];

const FAQS = [
  {
    q: 'What counts toward the active invoice limit?',
    a: 'Only open, partially paid, overdue, or disputed invoices count toward your active cap. Settled (paid), draft, cancelled, and sample sandbox invoices do not consume your plan quota.',
  },
  {
    q: 'Can RemitWard send an email without our approval?',
    a: 'By default every cadence rule requires explicit human approval in the Approval Inbox, and sample sandbox accounts are blocked at the server level from dispatching external email.',
  },
  {
    q: 'How are AI credits consumed?',
    a: 'Generating a tone-calibrated collection draft or classifying an incoming customer reply uses 1 AI credit. Editing an existing draft manually uses zero credits.',
  },
  {
    q: 'How do refunds and cancellations work?',
    a: 'You can cancel anytime from Billing & Plans. Initial paid upgrades also include a 14-day refund window—see our Refund Policy for full details.',
  },
];

const PRICING_FAQ_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
};

export function PricingPage() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);

  return (
    <div className="py-14 lg:py-20">
      <SeoHead
        title="Pricing — Free Starter to Managed B2B AR Plans"
        description="Start free on RemitWard Starter (10 active unpaid invoices, 50 AI credits/mo) and scale cleanly to Growth, Pro, Managed, or Custom enterprise overrides."
        canonicalPath="/pricing"
        structuredData={PRICING_FAQ_JSON_LD}
      />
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
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-2xl border p-6 shadow-xs ${
                plan.featured
                  ? 'border-brand-600 bg-surface ring-1 ring-brand-600'
                  : 'border-line bg-surface'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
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

                <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-xs text-ink">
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
                className={`mt-7 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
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

        {/* Custom Enterprise Callout */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Need more than 1,500 active invoices or custom seats?
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Our Custom tier supports up to 10,000+ active invoices, 100 seats, and tailored entitlement overrides.
            </p>
          </div>
          <Link
            to="/contact"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
          >
            Request Custom Plan
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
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