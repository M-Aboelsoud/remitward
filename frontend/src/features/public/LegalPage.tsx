import { SeoHead } from '../../components/seo/SeoHead';
interface LegalPageProps {
  variant: 'terms' | 'privacy' | 'refund';
}

export function LegalPage({ variant }: LegalPageProps) {
  const titles: Record<LegalPageProps['variant'], string> = {
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    refund: 'Refund & Cancellation Policy',
  };
  
  const seoDescriptions: Record<LegalPageProps['variant'], string> = {
  terms: 'Terms of Service governing commercial B2B accounts receivable access and subscriptions on RemitWard.',
  privacy: 'Privacy Policy detailing GDPR/UK GDPR Data Controller and Data Processor roles, sub-processors, and tenant security on RemitWard.',
  refund: 'Refund and Cancellation Policy for RemitWard paid subscriptions, including our 14-day initial upgrade refund window.',
};
  const canonicalPaths: Record<LegalPageProps['variant'], string> = {
    terms: '/terms',
    privacy: '/privacy',
    refund: '/refund-policy',
  };

  return (
    <div className="py-14 lg:py-20">
      <SeoHead
        title={titles[variant]}
        description={seoDescriptions[variant]}
        canonicalPath={canonicalPaths[variant]}
      />
      <div className="mx-auto max-w-3xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="border-b border-line pb-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-700">
            RemitWard Legal
          </div>
          <h1 className="mt-1 text-2xl font-bold text-ink sm:text-3xl">{titles[variant]}</h1>
          <p className="mt-1 text-xs text-ink-muted">Effective Date: December 2026</p>
        </div>

        {variant === 'terms' ? (
          <div className="space-y-4 text-sm leading-relaxed text-ink-muted">
            <p>
              These Terms of Service (&ldquo;Terms&rdquo;) govern your business entity&apos;s access to and use of the RemitWard accounts receivable software platform (&ldquo;Service&rdquo;). By creating a workspace or accepting a team invitation, you represent that you are authorized to bind your organization to these Terms.
            </p>
            <h2 className="text-base font-semibold text-ink">1. B2B Scope &amp; Acceptable Use</h2>
            <p>
              RemitWard is designed solely for legitimate commercial accounts receivable management. You confirm that you hold a valid commercial relationship with every debtor contact uploaded to your workspace and that you will not use the Service for unsolicited bulk marketing, harassment, deceptive notices, or unlawful debt collection practices under applicable local or international law.
            </p>
            <h2 className="text-base font-semibold text-ink">2. Human Approval &amp; Outbound Communications</h2>
            <p>
              AI-generated follow-up drafts and reply classifications are decision-support tools. Your team retains full editorial and legal responsibility for reviewing, editing, and approving every communication dispatched from your workspace.
            </p>
            <h2 className="text-base font-semibold text-ink">3. Financial Ledger &amp; Non-Advisory Notice</h2>
            <p>
              RemitWard provides append-only payment tracking, aging reports, and audit logs to support operational collections. RemitWard does not provide licensed accounting, tax, legal, or debt-collection agency representation.
            </p>
            <h2 className="text-base font-semibold text-ink">4. Subscriptions, Taxes &amp; Merchant of Record</h2>
            <p>
              Paid subscriptions renew automatically on a monthly or annual cycle until cancelled. Depending on your region, subscription checkout, invoicing, and applicable VAT/GST/sales tax collection may be processed by our authorized Merchant of Record.
            </p>
            <h2 className="text-base font-semibold text-ink">5. Suspension, Export &amp; Limitation of Liability</h2>
            <p>
              We may suspend workspaces exhibiting spam complaints, bounced-list abuse, or security violations. You may export your receivables data via CSV or printable statements while your account is active. To the maximum extent permitted by applicable law, RemitWard&apos;s aggregate liability is limited to the subscription fees paid in the twelve (12) months preceding the claim.
            </p>
          </div>
        ) : variant === 'privacy' ? (
          <div className="space-y-4 text-sm leading-relaxed text-ink-muted">
            <p>
              This Privacy Policy explains how RemitWard collects, processes, and safeguards personal and business information globally, including rights aligned with the EU GDPR, UK GDPR, and international data protection frameworks.
            </p>
            <h2 className="text-base font-semibold text-ink">1. Data Controller vs. Data Processor Roles</h2>
            <p>
              For workspace user accounts (such as your name, work email, job title, and billing metadata), RemitWard acts as a <strong>Data Controller</strong>. For business customer contacts, invoice records, and correspondence uploaded into your workspace, your organization acts as the <strong>Data Controller</strong> and RemitWard acts strictly as a <strong>Data Processor</strong> operating on your documented instructions.
            </p>
            <h2 className="text-base font-semibold text-ink">2. Lawful Basis &amp; Purpose of Processing</h2>
            <p>
              We process account and operational data to perform our contract with your organization, maintain financial ledger and security audit logs (legitimate interest and legal compliance), and deliver transactional or customer-approved collection notices. We do not sell tenant data or use your private financial records to train public AI models.
            </p>
            <h2 className="text-base font-semibold text-ink">3. Sub-Processors &amp; International Transfers</h2>
            <p>
              To deliver the Service, RemitWard relies on vetted infrastructure sub-processors for cloud hosting, transactional email delivery (Resend), AI text drafting/classification (Google Gemini API), and subscription billing. Where data crosses international borders, transfers are governed by appropriate contractual safeguards.
            </p>
            <h2 className="text-base font-semibold text-ink">4. Retention &amp; Data Subject Rights</h2>
            <p>
              Workspace records remain available while your subscription is active. Account holders and EU/UK/international data subjects may request access, correction, export, restriction, or erasure of personal data by contacting{' '}
              <a href="mailto:hello@remitward.com" className="font-semibold text-brand-700 hover:underline">
                hello@remitward.com
              </a>
              . Operational audit logs may be retained where required for security or statutory record-keeping.
            </p>
            <h2 className="text-base font-semibold text-ink">5. Security Measures</h2>
            <p>
              Access is protected by tenant-scoped database isolation, 4-tier RBAC, hashed bearer tokens, HTTPS encryption in transit, and HMAC-verified webhook endpoints.
            </p>
          </div>
        ) : (
          <div className="space-y-4 text-sm leading-relaxed text-ink-muted">
            <p>
              We aim to keep RemitWard billing clear and predictable for every team. Because our Starter plan is free to use indefinitely, we encourage testing the workspace, CSV importer, and approval workflow before upgrading to a paid tier.
            </p>
            <h2 className="text-base font-semibold text-ink">1. Subscription Cancellation</h2>
            <p>
              Workspace Owners can cancel a paid subscription at any time from <strong>Billing &amp; Plans</strong>. Cancellation takes effect at the end of your current paid billing period, and you retain full paid-tier access until that period concludes. After expiration, your workspace reverts to Starter limits while preserving read and export access to your historical ledger.
            </p>
            <h2 className="text-base font-semibold text-ink">2. 14-Day Refund Window on Initial Paid Upgrades</h2>
            <p>
              If you upgrade to a paid plan and determine within <strong>14 calendar days</strong> of your initial charge that RemitWard does not meet your business needs, contact{' '}
              <a href="mailto:hello@remitward.com" className="font-semibold text-brand-700 hover:underline">
                hello@remitward.com
              </a>{' '}
              with your workspace name and invoice receipt for a full refund.
            </p>
            <h2 className="text-base font-semibold text-ink">3. Renewals &amp; Billing Errors</h2>
            <p>
              Recurring renewal charges are generally non-refundable once the renewal period begins, except where required by applicable consumer/local law or in the case of a verified duplicate charge or billing error, which we refund promptly upon review.
            </p>
            <h2 className="text-base font-semibold text-ink">4. Merchant of Record Processing</h2>
            <p>
              Where payments are processed by an authorized Merchant of Record, approved refunds are returned directly to the original payment method within standard banking settlement timelines (typically 5–10 business days).
            </p>
          </div>
        )}
      </div>
    </div>
  );
}