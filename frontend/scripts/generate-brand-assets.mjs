import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const publicDir = path.resolve(import.meta.dirname, '../public');
const faviconSvg = await fs.readFile(path.join(publicDir, 'favicon.svg'));

const iconTargets = [
  { file: 'favicon-32x32.png', size: 32 },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
];

for (const target of iconTargets) {
  await sharp(faviconSvg)
    .resize(target.size, target.size)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, target.file));
}

const ogSvg = `
<svg width="1200" height="630" viewBox="0 0 1200 630" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0F172A"/>
      <stop offset="60%" stop-color="#1E3A8A"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
    <linearGradient id="badge" x1="0" y1="0" x2="88" y2="88" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2563EB"/>
      <stop offset="100%" stop-color="#1D4ED8"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1060" cy="110" r="240" fill="#FFFFFF" fill-opacity="0.05"/>
  <circle cx="140" cy="590" r="220" fill="#60A5FA" fill-opacity="0.08"/>

  <!-- Card Container -->
  <rect x="72" y="68" width="1056" height="494" rx="28" fill="#0F172A" fill-opacity="0.48" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1.5"/>

  <!-- Shield Emblem -->
  <g transform="translate(124, 124)">
    <rect width="76" height="76" rx="18" fill="url(#badge)"/>
    <path d="M38 14L59 22.5V38.2C59 51.3 50 61.9 38 65.8C26 61.9 17 51.3 17 38.2V22.5L38 14Z" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round"/>
    <path d="M28.2 39.6L35 46.4L48.8 31.8" stroke="#FFFFFF" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <text x="220" y="176" fill="#FFFFFF" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="44" font-weight="700" letter-spacing="-0.8">RemitWard</text>
  <rect x="466" y="143" width="150" height="36" rx="18" fill="#DBEAFE" fill-opacity="0.16" stroke="#93C5FD" stroke-opacity="0.4"/>
  <text x="541" y="166" text-anchor="middle" fill="#DBEAFE" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="16" font-weight="600" letter-spacing="1.2">B2B AR OPS</text>

  <!-- Main Headline -->
  <text x="124" y="294" fill="#FFFFFF" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="54" font-weight="700" letter-spacing="-1.2">Human-approved B2B</text>
  <text x="124" y="360" fill="#FFFFFF" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="54" font-weight="700" letter-spacing="-1.2">invoice collections.</text>

  <!-- Subtitle -->
  <text x="124" y="422" fill="#CBD5E1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="24" font-weight="400">Exact decimal ledgers, dispute &amp; promise guardrails, and AI follow-ups</text>
  <text x="124" y="456" fill="#CBD5E1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="24" font-weight="400">built for disciplined SME finance teams.</text>

  <!-- Footer Pills -->
  <text x="124" y="520" fill="#93C5FD" font-family="JetBrains Mono, Consolas, monospace" font-size="18" font-weight="600">remitward.com  ·  Zero unapproved emails  ·  Append-only ledger</text>
</svg>
`;

await sharp(Buffer.from(ogSvg))
  .resize(1200, 630)
  .png({ compressionLevel: 9 })
  .toFile(path.join(publicDir, 'og-image.png'));

console.log('Generated PNG brand icons and 1200x630 og-image.png in frontend/public/');