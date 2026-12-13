// Generates clean wheelchair SVG illustrations for all models in src/data/products.json.
// Usage: npm run images   (pass --force to overwrite existing SVGs)
// Replace any SVG with a real photo by placing the image in public/images/products/ and updating products.json.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const products = JSON.parse(readFileSync(join(root, 'src/data/products.json'), 'utf8'));
const force = process.argv.includes('--force');

const palette = {
  'lightweight-folding': ['#eff6ff', '#bfdbfe', '#1d4ed8'],
  'electric-power': ['#fff7ed', '#fed7aa', '#c2410c'],
  'transport-chairs': ['#ecfdf5', '#a7f3d0', '#047857'],
  'heavy-duty-bariatric': ['#f1f5f9', '#cbd5e1', '#334155'],
  'reclining-tilt': ['#f5f3ff', '#ddd6fe', '#6d28d9'],
};

const esc = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);

const wheelchairSvg = (type, c) => {
  if (type === 'electric-power') {
    return `
      <rect x="330" y="135" width="26" height="145" rx="12" fill="${c}"/>
      <rect x="330" y="255" width="145" height="26" rx="12" fill="${c}"/>
      <rect x="355" y="285" width="100" height="54" rx="12" fill="${c}" opacity=".85"/>
      <path d="M465 268 L495 345 L525 345" fill="none" stroke="${c}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M450 220 L488 220 L488 258" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round"/>
      <circle cx="488" cy="212" r="10" fill="${c}"/>
      <circle cx="355" cy="355" r="56" fill="none" stroke="${c}" stroke-width="18"/>
      <circle cx="355" cy="355" r="18" fill="${c}"/>
      <circle cx="470" cy="376" r="32" fill="none" stroke="${c}" stroke-width="14"/>
      <circle cx="470" cy="376" r="10" fill="${c}"/>`;
  }
  if (type === 'transport-chairs') {
    return `
      <path d="M315 130 L340 130 L340 275 L465 275 L495 355 L520 355" fill="none" stroke="${c}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M340 215 L445 215" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
      <path d="M340 275 L340 365 M340 315 L465 365" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
      <circle cx="345" cy="368" r="36" fill="none" stroke="${c}" stroke-width="14"/>
      <circle cx="345" cy="368" r="10" fill="${c}"/>
      <circle cx="472" cy="374" r="30" fill="none" stroke="${c}" stroke-width="12"/>
      <circle cx="472" cy="374" r="9" fill="${c}"/>`;
  }
  if (type === 'reclining-tilt') {
    return `
      <path d="M275 135 L335 268 L475 268 L535 315" fill="none" stroke="${c}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M320 215 L440 215" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
      <circle cx="272" cy="128" r="16" fill="${c}" opacity=".85"/>
      <circle cx="352" cy="336" r="76" fill="none" stroke="${c}" stroke-width="14"/>
      <circle cx="352" cy="336" r="56" fill="none" stroke="${c}" stroke-width="5" opacity=".45"/>
      <circle cx="352" cy="336" r="14" fill="${c}"/>
      <circle cx="478" cy="378" r="28" fill="none" stroke="${c}" stroke-width="12"/>
      <circle cx="268" cy="390" r="12" fill="${c}" opacity=".75"/>`;
  }
  // Default: manual folding or heavy-duty bariatric
  const strokeW = type === 'heavy-duty-bariatric' ? 20 : 15;
  return `
    <path d="M312 132 L342 132 L342 268 L470 268 L498 355 L524 355" fill="none" stroke="${c}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M342 212 L448 212" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
    <circle cx="354" cy="332" r="80" fill="none" stroke="${c}" stroke-width="${strokeW - 2}"/>
    <circle cx="354" cy="332" r="60" fill="none" stroke="${c}" stroke-width="5" opacity=".45"/>
    <circle cx="354" cy="332" r="15" fill="${c}"/>
    <circle cx="478" cy="378" r="28" fill="none" stroke="${c}" stroke-width="12"/>
    <circle cx="478" cy="378" r="8" fill="${c}"/>`;
};

mkdirSync(join(root, 'public/images/products'), { recursive: true });
let created = 0;
for (const p of products) {
  if (!p.image?.startsWith('/images/products/') || !p.image.endsWith('.svg')) continue;
  const out = join(root, 'public', p.image);
  if (existsSync(out) && !force) continue;
  const [bg, mid, main] = palette[p.category] ?? ['#f8fafc', '#e2e8f0', '#334155'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" role="img" aria-label="${esc(p.name)}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
  <rect width="800" height="600" fill="url(#g)"/>
  <ellipse cx="400" cy="422" rx="195" ry="20" fill="#000" opacity=".08"/>
  ${wheelchairSvg(p.category, main)}
  <text x="400" y="486" text-anchor="middle" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="32" font-weight="700" fill="${main}">${esc(p.name)}</text>
  <text x="400" y="524" text-anchor="middle" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="19" fill="${main}" opacity=".72">${esc(p.modelCode || '')} · ${esc(p.badge || '')}</text>
</svg>`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg, 'utf8');
  created++;
}
console.log(`Generated ${created} wheelchair illustrations.`);
