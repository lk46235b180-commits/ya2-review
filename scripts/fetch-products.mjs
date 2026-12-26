// Fetches product data and up to 2 main images from Mobility Department (Shopify .json endpoints).
// Usage:
//   1. Paste Mobility Department product URLs into scripts/products-queue.txt (1 URL per line).
//   2. Run: npm run fetch:products   (or: node scripts/fetch-products.mjs)
// Output:
//   - Images saved to public/images/products/<handle>-1.<ext>, <handle>-2.<ext>
//   - Product JSON saved to scripts/fetched-data.json with affiliateUrl (?aff=340)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUEUE_FILE = join(ROOT, 'scripts/products-queue.txt');
const OUTPUT_FILE = join(ROOT, 'scripts/fetched-data.json');
const IMAGES_DIR = join(ROOT, 'public/images/products');

const AFF_PARAM = 'aff';
const AFF_VALUE = '340';
const MAX_IMAGES = 2;
const USER_AGENT = 'WheelchairPicksProductFetcher/1.0 (+https://wheelchairpicks.pages.dev)';

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', bull: '•', middot: '·', deg: '°', times: '×',
};

function decodeEntities(str) {
  return String(str ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, body) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const code = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

function stripHtml(html) {
  let s = String(html ?? '');
  for (let i = 0; i < 2; i++) {
    s = s
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|iframe)[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|h[1-6]|tr|section|article)\s*>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '');
    s = decodeEntities(s);
  }
  return s
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n\n')
    .trim();
}

/** Extracts key-value specs from HTML tables (<tr><th>/<td>) and "Label: Value" list items. */
function extractSpecs(bodyHtml) {
  const specs = {};
  const html = String(bodyHtml ?? '');

  // 1. Parse 2-column HTML table rows
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
  let rowMatch;
  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const cells = [];
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      cells.push(stripHtml(cellMatch[1]).replace(/\s+/g, ' ').trim());
    }
    if (cells.length >= 2 && cells[0] && cells[1] && cells[0].length <= 60) {
      const key = cells[0].replace(/:$/, '').trim();
      if (key && !specs[key]) specs[key] = cells[1];
    }
  }

  // 2. Parse "Label: Value" bullets inside <li>
  const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let liMatch;
  while ((liMatch = liRegex.exec(html)) !== null) {
    const line = stripHtml(liMatch[1]).replace(/\s+/g, ' ').trim();
    const colonIdx = line.indexOf(':');
    if (colonIdx > 1 && colonIdx <= 45) {
      const key = line.slice(0, colonIdx).trim();
      const val = line.slice(colonIdx + 1).trim();
      if (key && val && !specs[key]) specs[key] = val;
    }
  }

  return specs;
}

function buildShopifyJsonUrl(rawUrl) {
  const url = new URL(rawUrl);
  const cleanPath = url.pathname.replace(/\/+$/, '').replace(/\.json$/i, '');
  url.pathname = `${cleanPath}.json`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

function buildAffiliateUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.pathname = url.pathname.replace(/\.json$/i, '');
  url.hash = '';
  url.searchParams.set(AFF_PARAM, AFF_VALUE);
  return url.toString();
}

function inferExtension(imgUrl, contentType) {
  const ct = (contentType ?? '').toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  if (ct.includes('avif')) return 'avif';
  try {
    const ext = new URL(imgUrl).pathname.split('.').pop()?.toLowerCase();
    if (ext && ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  } catch {}
  return 'jpg';
}

async function downloadImages(handle, images) {
  mkdirSync(IMAGES_DIR, { recursive: true });
  const savedPaths = [];
  const selected = (images ?? []).slice(0, MAX_IMAGES);

  for (let i = 0; i < selected.length; i++) {
    const src = selected[i]?.src;
    if (!src) continue;
    try {
      const res = await fetch(src, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) {
        console.warn(`  [warn] Image ${i + 1} HTTP ${res.status}: ${src}`);
        continue;
      }
      const ext = inferExtension(src, res.headers.get('content-type'));
      const filename = `${handle}-${i + 1}.${ext}`;
      const absPath = join(IMAGES_DIR, filename);
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(absPath, buf);
      savedPaths.push(`/images/products/${filename}`);
    } catch (err) {
      console.warn(`  [warn] Failed to download image ${i + 1}: ${err.message}`);
    }
  }
  return savedPaths;
}

function readQueue() {
  if (!existsSync(QUEUE_FILE)) return [];
  return readFileSync(QUEUE_FILE, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

async function fetchProduct(rawUrl) {
  const jsonUrl = buildShopifyJsonUrl(rawUrl);
  const res = await fetch(jsonUrl, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} when fetching ${jsonUrl}`);
  }
  const payload = await res.json();
  const p = payload?.product;
  if (!p) {
    throw new Error(`Unexpected Shopify response (missing "product") from ${jsonUrl}`);
  }

  const handle = String(p.handle || `product-${p.id}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const firstVariant = Array.isArray(p.variants) ? p.variants[0] : undefined;
  const price = firstVariant?.price ? Number(firstVariant.price) : 0;
  const compareAtPrice = firstVariant?.compare_at_price ? Number(firstVariant.compare_at_price) : null;
  const description = stripHtml(p.body_html);
  const specs = extractSpecs(p.body_html);
  const tags = typeof p.tags === 'string'
    ? p.tags.split(',').map((t) => t.trim()).filter(Boolean)
    : Array.isArray(p.tags)
      ? p.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

  const localImages = await downloadImages(handle, p.images);
  const cleanSourceUrl = buildShopifyJsonUrl(rawUrl).replace(/\.json$/i, '');

  return {
    id: handle,
    shopifyId: p.id,
    name: stripHtml(p.title),
    brand: stripHtml(p.vendor),
    productType: stripHtml(p.product_type),
    price,
    compareAtPrice,
    sku: firstVariant?.sku || '',
    description,
    specs,
    tags,
    images: localImages,
    image: localImages[0] ?? '',
    sourceUrl: cleanSourceUrl,
    affiliateUrl: buildAffiliateUrl(cleanSourceUrl),
    variants: (p.variants ?? []).map((v) => ({
      id: v.id,
      title: v.title,
      price: Number(v.price) || 0,
      sku: v.sku || '',
    })),
    fetchedAt: new Date().toISOString(),
  };
}

async function main() {
  const urls = readQueue();
  if (urls.length === 0) {
    console.log('scripts/products-queue.txt has no URLs yet. Add Mobility Department product URLs (1 per line) and re-run.');
    writeFileSync(OUTPUT_FILE, '[]\n', 'utf8');
    return;
  }

  console.log(`Fetching ${urls.length} product(s) from Mobility Department...`);
  const results = [];
  for (const rawUrl of urls) {
    try {
      console.log(`→ ${rawUrl}`);
      const item = await fetchProduct(rawUrl);
      results.push(item);
      console.log(`  ✓ ${item.name} ($${item.price}) · ${item.images.length} image(s) saved`);
    } catch (err) {
      console.error(`  ✕ Failed for ${rawUrl}: ${err.message}`);
    }
  }

  writeFileSync(OUTPUT_FILE, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  console.log(`\nDone. Saved ${results.length}/${urls.length} product(s) to scripts/fetched-data.json.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
