import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  MailCheck,
  PauseCircle,
  Play,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/authContext';
import { SeoHead } from '../../components/seo/SeoHead';
import { ORGANIZATION_JSON_LD, SOFTWARE_APPLICATION_JSON_LD } from '../../config/seo';
import { DemoVideoFacade } from './DemoVideoFacade';

const DEMO_VIDEO_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: 'RemitWard in 90 Seconds — AI-Powered B2B Accounts Receivable (Zero Auto-Send)',
  description:
    'See how RemitWard turns any Excel (.xlsx) or CSV aging report into a verified receivables ledger and a human-approved AI follow-up workflow in under 90 seconds.',
  thumbnailUrl: 'https://i.ytimg.com/vi/bZo6OrXzJj8/maxresdefault.jpg',
  uploadDate: '2026-12-28T00:00:00Z',
  duration: 'PT1M26S',
  embedUrl: 'https://www.youtube-nocookie.com/embed/bZo6OrXzJj8',
  contentUrl: 'https://www.youtube.com/watch?v=bZo6OrXzJj8',
};

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Import Excel (.xlsx) or CSVs — or Try the Sandbox',
    description:
      'Upload exports from any accounting tool or ERP with automatic column mapping, dry-run validation, and atomic rollback—or explore 12 sample invoices in one click.',
    icon: FileSpreadsheet,
  },
  {
    step: '02',
    title: 'Deterministic Guardrails Filter Every Account',
    description:
      'Before a single reminder is queued, RemitWard checks exact DECIMAL ledger balances and automatically suppresses paid, disputed, paused, or promised invoices.',
    icon: PauseCircle,
  },
  {
    step: '03',
    title: 'Gemini Drafts Tone-Calibrated Copy for Sign-Off',
    description:
      'AI writes concise, context-accurate reminders tailored to overdue stage and includes your IBAN or payment link—but nothing leaves your domain without 1-click human approval.',
    icon: Sparkles,
  },
  {
    step: '04',
    title: 'Triage Replies & Reconcile to an Immutable Ledger',
    description:
      'Incoming customer replies are classified into promises or disputes with 1-click workflow handoffs, while partial payments and reversals stay locked in an append-only ledger.',
    icon: Scale,
  },
];

const COMPARISON_ROWS = [
  {
    feature: 'Blocks reminders on disputed or promised invoices',
    remitward: true,
    accountingTools: false,
    spreadsheets: false,
  },
  {
    feature: 'Human approval inbox before any email sends',
    remitward: true,
    accountingTools: false,
    spreadsheets: true,
  },
  {
    feature: 'AI reply triage (detects promises & disputes)',
    remitward: true,
    accountingTools: false,
    spreadsheets: false,
  },
  {
    feature: 'Append-only ledger with mandatory reversal reasons',
    remitward: true,
    accountingTools: 'Partial',
    spreadsheets: false,
  },
  {
    feature: '2-minute Excel & CSV onboarding without ERP lock-in',
    remitward: true,
    accountingTools: false,
    spreadsheets: true,
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);

  return (
    <div>
      <SeoHead
        title="B2B Accounts Receivable & Human-Approved Collections"
        description="Collect overdue B2B invoices faster with human-approved AI follow-ups, exact decimal payment ledgers, dispute & promise guardrails, and immutable audit logs."
        canonicalPath="/"
        structuredData={[
          SOFTWARE_APPLICATION_JSON_LD,
          ORGANIZATION_JSON_LD,
          DEMO_VIDEO_JSON_LD,
        ]}
      />
      {/* Hero Section */}
      <section className="border-b border-line bg-surface">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-20">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Human-in-the-Loop Accounts Receivable
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-5xl lg:leading-[1.12]">
              Collect overdue B2B invoices faster—without risking client relationships.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
              RemitWard combines a deterministic decimal receivables ledger, automatic suppression guardrails, and Gemini-drafted follow-ups that wait for your 1-click sign-off before sending.
            </p>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                to={isSignedIn ? '/dashboard' : '/register'}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-brand-700"
              >
                {isSignedIn ? 'Open Your Command Center' : 'Start Free Workspace'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#demo"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-canvas px-5 py-3 text-sm font-semibold text-ink hover:bg-slate-100"
              >
                <Play className="h-4 w-4 text-brand-600" />
                Watch 90s Demo
              </a>
              <Link
                to="/pricing"
                className="inline-flex min-h-12 items-center justify-center px-2 py-3 text-sm font-semibold text-ink-muted hover:text-ink"
              >
                Compare Plans →
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs font-medium text-ink-muted">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Free Starter plan (10 active invoices · 50 AI credits)
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                No ERP migration required
              </span>
            </div>
          </div>

          {/* Interactive-Style Product Preview Card */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-line bg-canvas p-4 shadow-lg sm:p-6">
              {/* Mock Window Bar */}
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-xs font-semibold text-ink">AI Approval Inbox</span>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  4 Guardrails Verified
                </span>
              </div>

              {/* Guardrail Pills */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Balance > 0', ok: true },
                  { label: 'No Dispute', ok: true },
                  { label: 'No Promise', ok: true },
                  { label: 'Account Active', ok: true },
                ].map((pill) => (
                  <div
                    key={pill.label}
                    className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">{pill.label}</span>
                  </div>
                ))}
              </div>

              {/* Sample Queued Item Card */}
              <div className="mt-4 space-y-3 rounded-xl border border-line bg-surface p-4 shadow-2xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-financial text-xs font-semibold text-brand-700">
                        INV-2026-0148
                      </span>
                      <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        Awaiting Approval
                      </span>
                      <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        7d Overdue
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-ink">
                      Meridian Industrial Contracting
                    </div>
                  </div>
                  <div className="font-financial text-base font-bold text-ink">USD 8,450.00</div>
                </div>

                <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-2.5 text-xs text-brand-950">
                  <div className="flex items-center gap-1.5 font-semibold text-brand-800">
                    <Sparkles className="h-3.5 w-3.5" />
                    Gemini Draft · Firm Follow-Up
                  </div>
                  <p className="mt-1 leading-relaxed text-ink-muted">
                    &ldquo;Hello Hassan, following up on invoice INV-2026-0148 for USD 8,450.00 (7 days past due). Please confirm your scheduled wire date or share remittance details so we can update our ledger…&rdquo;
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <MailCheck className="h-3.5 w-3.5 text-emerald-600" />
                    IBAN &amp; Reply-To verified
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-semibold text-ink">
                      Edit Copy
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
                      <Send className="h-3 w-3" />
                      Approve &amp; Send
                    </span>
                  </div>
                </div>
              </div>

              {/* Suppressed Example Strip */}
              <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-950">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    <strong>INV-2026-0139</strong> auto-suppressed — Active promise to pay by Friday
                  </span>
                </div>
                <span className="font-financial hidden font-semibold text-amber-900 sm:inline">
                  USD 5,200.00
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 90-Second Product Walkthrough Video (Zero-Overhead Click-to-Play Facade) */}
      <section id="demo" className="scroll-mt-16 border-b border-line bg-canvas py-14 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              See RemitWard in Action
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              From raw Excel sheet to human-approved follow-up in 90 seconds
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
              Watch how custom columns auto-map, deterministic aging buckets update, and Gemini drafts wait for your 1-click sign-off—with zero automatic emails.
            </p>
          </div>

          <DemoVideoFacade />
        </div>
      </section>

      {/* Core Pillars Strip */}
      <section className="border-b border-line bg-surface py-10">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 lg:grid-cols-4 sm:px-6 lg:px-8">
          {[
            {
              metric: 'DECIMAL(19,4)',
              title: 'Zero Floating-Point Drift',
              detail: 'Every invoice, partial payment, and reversal runs on exact arbitrary-precision math.',
            },
            {
              metric: '1-Click Sign-Off',
              title: 'Human-Supervised AI',
              detail: 'Gemini drafts context-accurate copy, while your team keeps 100% control over dispatch.',
            },
            {
              metric: 'Auto-Suppression',
              title: 'Zero Embarrassing Nudges',
              detail: 'Paid, disputed, paused, and promised accounts are blocked right up to dispatch.',
            },
            {
              metric: 'Immutable Trail',
              title: 'Audit-Ready Governance',
              detail: 'Every ledger reversal, role change, and email send is recorded with Before/After diffs.',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-line bg-canvas p-5 shadow-2xs">
              <div className="font-financial text-xs font-bold uppercase tracking-wide text-brand-700">
                {item.metric}
              </div>
              <h2 className="mt-1.5 text-sm font-semibold text-ink">{item.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4-Step Workflow Section */}
      <section id="workflow" className="border-b border-line bg-canvas py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              End-to-End Collections Workflow
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              From raw Excel or CSV export to reconciled cash in four controlled steps
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
              Built for agencies, consultancies, and B2B suppliers that want disciplined cash collection without turning finance into a full-time chasing job.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="flex flex-col justify-between rounded-xl border border-line bg-surface p-5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="font-financial text-xs font-bold text-ink-muted">
                        STEP {item.step}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-ink">{item.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">{item.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why RemitWard Comparison */}
      <section className="border-b border-line bg-surface py-16 lg:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              Why Finance Teams Switch
            </span>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Built specifically for the gap between spreadsheets and $1,000/mo ERPs
            </h2>
          </div>

          <div className="mt-10 overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-line text-left text-xs sm:text-sm">
                <thead className="bg-canvas text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="px-5 py-3.5">Capability</th>
                    <th className="px-5 py-3.5 text-center text-brand-700">RemitWard</th>
                    <th className="px-5 py-3.5 text-center">Basic Invoicing Apps</th>
                    <th className="px-5 py-3.5 text-center">Manual Spreadsheets</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.feature}>
                      <td className="px-5 py-3.5 font-medium text-ink">{row.feature}</td>
                      <td className="px-5 py-3.5 text-center">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                          <Check className="h-4 w-4" />
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-center text-ink-muted">
                        {typeof row.accountingTools === 'string' ? (
                          <span className="text-xs font-medium">{row.accountingTools}</span>
                        ) : row.accountingTools ? (
                          <Check className="mx-auto h-4 w-4 text-emerald-600" />
                        ) : (
                          <X className="mx-auto h-4 w-4 text-slate-300" />
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center text-ink-muted">
                        {row.spreadsheets ? (
                          <Check className="mx-auto h-4 w-4 text-emerald-600" />
                        ) : (
                          <X className="mx-auto h-4 w-4 text-slate-300" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Conversion Banner */}
      <section className="bg-canvas py-16">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-muted">
            <Lock className="h-3.5 w-3.5 text-brand-600" />
            Multi-tenant isolation · 4-tier RBAC · Printable Customer Statements
          </div>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Ready to bring discipline to your accounts receivable?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
            Create your free workspace in under two minutes, load the 12-invoice sandbox to test the approval loop, or import your live Excel or CSV receivables immediately.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to={isSignedIn ? '/dashboard' : '/register'}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {isSignedIn ? 'Return to Command Center' : 'Launch Free Starter Workspace'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/security"
              className="inline-flex min-h-12 items-center justify-center rounded-lg border border-line bg-surface px-6 py-3 text-sm font-semibold text-ink hover:bg-slate-100"
            >
              Inspect Security Architecture
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}