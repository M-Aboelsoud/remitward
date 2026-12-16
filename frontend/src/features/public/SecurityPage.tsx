import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  FileCheck2,
  KeyRound,
  Lock,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../auth/authContext';
import { SeoHead } from '../../components/seo/SeoHead';

const PILLARS = [
  {
    icon: Database,
    title: 'Strict Multi-Tenant Isolation',
    detail:
      'Every customer, invoice, payment, rule, and audit log row is scoped to an organization_id at both the database query layer and API middleware boundary.',
  },
  {
    icon: Scale,
    title: 'Append-Only DECIMAL(19,4) Ledger',
    detail:
      'Financial balances use arbitrary-precision bcmath arithmetic—never IEEE floating-point math. Posted payments cannot be edited or deleted; corrections require an explicit reversal entry with a mandatory reason.',
  },
  {
    icon: ShieldAlert,
    title: 'Last-Millisecond Suppression Guardrails',
    detail:
      'Even after a follow-up draft is approved, RemitWard re-evaluates invoice balance, disputes, payment promises, customer pause flags, and sandbox status immediately before calling mail transport.',
  },
  {
    icon: KeyRound,
    title: '4-Tier Capability RBAC',
    detail:
      'Granular permissions separate Owner, Admin, Finance, and Read-Only roles so junior operators can log receipts without altering cadence rules, billing plans, or outbound approvals.',
  },
  {
    icon: FileCheck2,
    title: 'Immutable Compliance Audit Trail',
    detail:
      'All critical actions—including AI draft generation, manual edits, email dispatches, payment reversals, and CSV batch rollbacks—are logged with actor attribution and Before/After snapshots.',
  },
  {
    icon: Lock,
    title: 'Signed Webhook Verification & CSV Sanitization',
    detail:
      'Inbound delivery and bounce webhooks are verified via HMAC-SHA256 Svix signatures with timestamp replay protection, and exported CSVs neutralize spreadsheet formula injection triggers.',
  },
];

export function SecurityPage() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);

  return (
    <div className="py-14 lg:py-20">
      <SeoHead
        title="Security, Tenant Isolation & Audit Governance"
        description="Learn how RemitWard protects B2B financial ledgers with tenant-scoped database isolation, 4-tier RBAC, append-only payment entries, and HMAC-verified webhooks."
        canonicalPath="/security"
      />
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Financial Integrity &amp; Data Governance
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Engineered so AI helps you collect—never hallucinate numbers or spam clients.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            RemitWard separates deterministic financial state from generative language models. AI never calculates balances, modifies ledger entries, or dispatches messages autonomously.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="rounded-xl border border-line bg-surface p-6 shadow-2xs">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-ink">{pillar.title}</h2>
                <p className="mt-2 text-xs leading-relaxed text-ink-muted">{pillar.detail}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 rounded-2xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
          <div>
            <h2 className="text-lg font-bold text-ink">Inspect the controls firsthand</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Spin up a free workspace and test the isolated sandbox and audit log in two minutes.
            </p>
          </div>
          <Link
            to={isSignedIn ? '/audit-logs' : '/register'}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            {isSignedIn ? 'View Live Audit Log' : 'Create Free Workspace'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}