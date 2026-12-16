import fs from 'node:fs/promises';
import path from 'node:path';

const distDir = path.resolve(import.meta.dirname, '../dist');
const baseHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');

const SITE_URL = 'https://remitward.com';

const PUBLIC_ROUTES = [
  {
    route: 'pricing',
    title: 'Pricing — Free Starter to Managed B2B AR Plans | RemitWard',
    description:
      'Start free on RemitWard Starter (10 active unpaid invoices, 50 AI credits/mo) and scale cleanly to Growth, Pro, Managed, or Custom enterprise overrides.',
  },
  {
    route: 'security',
    title: 'Security, Tenant Isolation & Audit Governance | RemitWard',
    description:
      'Learn how RemitWard protects B2B financial ledgers with tenant-scoped database isolation, 4-tier RBAC, append-only payment entries, and HMAC-verified webhooks.',
  },
  {
    route: 'contact',
    title: 'Contact Sales & Support | RemitWard',
    description:
      'Reach the RemitWard team for CSV onboarding, custom enterprise seat or invoice overrides, security reviews, and billing questions.',
  },
  {
    route: 'terms',
    title: 'Terms of Service | RemitWard',
    description:
      'Terms of Service governing commercial B2B accounts receivable access and subscriptions on RemitWard.',
  },
  {
    route: 'privacy',
    title: 'Privacy Policy | RemitWard',
    description:
      'Privacy Policy detailing GDPR/UK GDPR Data Controller and Data Processor roles, sub-processors, and tenant security on RemitWard.',
  },
  {
    route: 'refund-policy',
    title: 'Refund & Cancellation Policy | RemitWard',
    description:
      'Refund and Cancellation Policy for RemitWard paid subscriptions, including our 14-day initial upgrade refund window.',
  },
];

function escapeAttr(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

for (const entry of PUBLIC_ROUTES) {
  const canonical = `${SITE_URL}/${entry.route}`;
  const safeTitle = escapeAttr(entry.title);
  const safeDesc = escapeAttr(entry.description);

  let html = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<link\s+rel="canonical"[\s\S]*?\/>/,
      `<link rel="canonical" href="${canonical}" />`
    )
    .replace(
      /<meta\s+property="og:title"[\s\S]*?\/>/,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"[\s\S]*?\/>/,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:url"[\s\S]*?\/>/,
      `<meta property="og:url" content="${canonical}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"[\s\S]*?\/>/,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"[\s\S]*?\/>/,
      `<meta name="twitter:description" content="${safeDesc}" />`
    );

  const routeDir = path.join(distDir, entry.route);
  await fs.mkdir(routeDir, { recursive: true });
  await fs.writeFile(path.join(routeDir, 'index.html'), html, 'utf8');
}

console.log(`Pre-rendered static crawler metadata for ${PUBLIC_ROUTES.length} public routes.`);