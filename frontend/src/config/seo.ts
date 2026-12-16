export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, '') || 'https://remitward.com';
export const SITE_NAME = 'RemitWard';
export const DEFAULT_DESCRIPTION =
  'RemitWard helps B2B finance teams collect overdue invoices faster with human-approved AI follow-ups, exact decimal payment ledgers, dispute & promise guardrails, and immutable audit logs.';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

export const SOFTWARE_APPLICATION_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'RemitWard',
  applicationCategory: 'BusinessApplication',
  applicationSubCategory: 'Accounts Receivable & Collections Management',
  operatingSystem: 'Web',
  url: SITE_URL,
  description: DEFAULT_DESCRIPTION,
  offers: [
    {
      '@type': 'Offer',
      name: 'Starter',
      price: '0',
      priceCurrency: 'USD',
    },
    {
      '@type': 'Offer',
      name: 'Growth',
      price: '99',
      priceCurrency: 'USD',
    },
    {
      '@type': 'Offer',
      name: 'Pro',
      price: '199',
      priceCurrency: 'USD',
    },
    {
      '@type': 'Offer',
      name: 'Managed',
      price: '299',
      priceCurrency: 'USD',
    },
  ],
};

export const ORGANIZATION_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'RemitWard',
  url: SITE_URL,
  logo: `${SITE_URL}/icon-512.png`,
  contactPoint: [
    {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: 'hello@remitward.com',
      availableLanguage: ['English'],
    },
  ],
};