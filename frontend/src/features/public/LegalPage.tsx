interface LegalPageProps {
  variant: 'terms' | 'privacy';
}

export function LegalPage({ variant }: LegalPageProps) {
  const isTerms = variant === 'terms';

  return (
    <div className="py-14 lg:py-20">
      <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="border-b border-line pb-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            RemitWard Legal
          </div>
          <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">
            {isTerms ? 'Terms of Service' : 'Privacy Policy'}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">Effective Date: December 2026</p>
        </div>

        {isTerms ? (
          <div className="space-y-4 text-sm leading-relaxed text-ink-muted">
            <p>
              RemitWard provides B2B accounts receivable management, ledger tracking, and human-supervised collection communication software. By creating a workspace, you confirm that you are authorized to act on behalf of your business entity and to contact the customer billing addresses you upload.
            </p>
            <h2 className="text-base font-semibold text-ink">1. Human Approval &amp; Outbound Communications</h2>
            <p>
              You retain full editorial and operational responsibility for all collection emails approved and dispatched through your workspace. You agree not to use RemitWard to send unsolicited bulk marketing or unlawful communications.
            </p>
            <h2 className="text-base font-semibold text-ink">2. Financial Records &amp; Audit Integrity</h2>
            <p>
              RemitWard maintains an append-only payment ledger and immutable audit log to support internal accounting controls. RemitWard is an operational software tool and does not provide licensed accounting, tax, or legal advice.
            </p>
            <h2 className="text-base font-semibold text-ink">3. Plan Quotas &amp; Availability</h2>
            <p>
              Workspace usage is governed by your active plan&apos;s invoice and AI credit entitlements. You may export your receivables data via CSV or printable statements at any time.
            </p>
          </div>
        ) : (
          <div className="space-y-4 text-sm leading-relaxed text-ink-muted">
            <p>
              RemitWard processes business contact and invoice metadata strictly to operate your accounts receivable workspace, generate requested AI follow-up drafts, and deliver approved customer notifications.
            </p>
            <h2 className="text-base font-semibold text-ink">1. Tenant Data Ownership &amp; Isolation</h2>
            <p>
              Your organization retains full ownership of all customer records, invoices, payment entries, uploaded logos, and correspondence logs. Workspace data is logically isolated per tenant and is never sold or shared across organizations.
            </p>
            <h2 className="text-base font-semibold text-ink">2. Subprocessors &amp; AI Drafting</h2>
            <p>
              When AI drafting or reply classification is invoked, only the relevant invoice and message context required to compose or classify that communication is transmitted to our configured AI provider.
            </p>
            <h2 className="text-base font-semibold text-ink">3. Security &amp; Retention</h2>
            <p>
              Authentication tokens are hashed, webhook payloads are cryptographically verified, and operational audit trails are preserved to protect financial record integrity.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}