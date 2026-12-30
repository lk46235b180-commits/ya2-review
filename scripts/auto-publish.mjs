// Auto-discovers 1 new wheelchair from Mobility Department (Shopify), downloads up to 2 images,
// generates a structured English review via Gemini API (gemini-2.5-flash), and appends it safely
// to src/data/products.json without modifying existing products.
//
// Required env var: GEMINI_API_KEY
// Usage: node scripts/auto-publish.mjs

import { readFileSync, writeFileSync, appendFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRODUCTS_FILE = join(ROOT, 'src/data/products.json');
const CATEGORIES_FILE = join(ROOT, 'src/data/categories.json');
const TAGS_FILE = join(ROOT, 'src/data/tags.json');
const IMAGES_DIR = join(ROOT, 'public/images/products');

const STORE_ORIGIN = 'https://mobilitydepartment.com';
const AFF_PARAM = 'aff';
const AFF_VALUE = '340';
const MAX_IMAGES = 2;
const GEMINI_MODEL = 'gemini-2.5-flash';
const USER_AGENT = 'WheelchairPicksAutoPublisher/1.0 (+https://wheelchairpicks.pages.dev)';

const COLLECTION_ENDPOINTS = [
  `${STORE_ORIGIN}/collections/folding-electric-wheelchairs/products.json?limit=50`,
  `${STORE_ORIGIN}/collections/electric-wheelchairs/products.json?limit=50`,
  `${STORE_ORIGIN}/collections/lightweight-wheelchairs/products.json?limit=50`,
  `${STORE_ORIGIN}/collections/wheelchairs/products.json?limit=50`,
  `${STORE_ORIGIN}/products.json?limit=100&page=1`,
  `${STORE_ORIGIN}/products.json?limit=100&page=2`,
];

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', bull: '•', middot: '·', deg: '°', times: '×',
};

function setGithubOutput(key, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (!outFile) return;
  const cleanVal = String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
  appendFileSync(outFile, `${key}=${cleanVal}\n`, 'utf8');
}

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

function extractSpecs(bodyHtml) {
  const specs = {};
  const html = String(bodyHtml ?? '');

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

function slugify(input) {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function buildAffiliateUrl(handle) {
  const url = new URL(`/products/${encodeURIComponent(handle)}`, STORE_ORIGIN);
  url.searchParams.set(AFF_PARAM, AFF_VALUE);
  return url.toString();
}

function normalizeHandleFromUrl(rawUrl) {
  try {
    const p = new URL(rawUrl).pathname;
    const match = p.match(/\/products\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]).toLowerCase() : '';
  } catch {
    return '';
  }
}

/** Returns true if a Shopify product looks like a real wheelchair (not an accessory or spare part). */
function isWheelchairProduct(p) {
  const title = String(p.title ?? '').toLowerCase();
  const type = String(p.product_type ?? '').toLowerCase();
  const tags = Array.isArray(p.tags) ? p.tags.join(' ').toLowerCase() : String(p.tags ?? '').toLowerCase();
  const firstPrice = Number(p.variants?.[0]?.price ?? 0);

  if (!p.handle || !p.title || firstPrice < 180) return false;
  if (!Array.isArray(p.images) || p.images.length === 0) return false;

  const excludePattern =
    /\b(battery|batteries|charger|cushion|pillow|bag|backpack|pouch|ramp|umbrella|cup\s*holder|cane\s*holder|joystick|controller|tire|wheel\s*set|caster|cover|flag|headrest|footrest|armrest|legrest|belt|harness|spacer\s*kit|accessory|accessories|parts?|replacement|warranty|gift\s*card|scooter|lift\s*chair|hospital\s*bed|mattress|stair\s*lift)\b/i;
  if (excludePattern.test(title)) return false;

  const includePattern = /\b(wheelchair|power\s*chair|powerchair|transport\s*chair|rollator)\b/i;
  return includePattern.test(title) || includePattern.test(type) || includePattern.test(tags);
}

async function discoverNewProduct(existingProducts) {
  const existingHandles = new Set(
    existingProducts
      .map((p) => normalizeHandleFromUrl(p.affiliateUrl || p.affiliate?.url || ''))
      .filter(Boolean),
  );
  const existingNames = new Set(existingProducts.map((p) => String(p.name ?? '').toLowerCase().trim()));
  const seenHandles = new Set();

  for (const endpoint of COLLECTION_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      });
      if (!res.ok) continue;
      const data = await res.json();
      const items = Array.isArray(data?.products) ? data.products : [];

      for (const p of items) {
        const handle = String(p.handle ?? '').toLowerCase();
        if (!handle || seenHandles.has(handle)) continue;
        seenHandles.add(handle);

        if (existingHandles.has(handle)) continue;
        if (existingNames.has(String(p.title ?? '').toLowerCase().trim())) continue;
        if (!isWheelchairProduct(p)) continue;

        return p;
      }
    } catch (err) {
      console.warn(`[warn] Failed scanning ${endpoint}: ${err.message}`);
    }
  }
  return null;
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
  const savedPublic = [];
  const savedAbs = [];
  const selected = (images ?? []).slice(0, MAX_IMAGES);

  for (let i = 0; i < selected.length; i++) {
    const src = selected[i]?.src;
    if (!src) continue;
    try {
      const res = await fetch(src, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) {
        console.warn(`[warn] Image ${i + 1} HTTP ${res.status}: ${src}`);
        continue;
      }
      const ext = inferExtension(src, res.headers.get('content-type'));
      const safeHandle = slugify(handle) || `wheelchair-${Date.now()}`;
      const filename = `${safeHandle}-${i + 1}.${ext}`;
      const absPath = join(IMAGES_DIR, filename);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) continue;
      writeFileSync(absPath, buf);
      savedAbs.push(absPath);
      savedPublic.push(`/images/products/${filename}`);
    } catch (err) {
      console.warn(`[warn] Failed downloading image ${i + 1}: ${err.message}`);
    }
  }
  return { savedPublic, savedAbs };
}

function cleanupFiles(absPaths) {
  for (const f of absPaths) {
    try {
      unlinkSync(f);
    } catch {}
  }
}

async function generateReviewWithGemini({ apiKey, shopifyProduct, cleanDescription, extractedSpecs, validCategories, validTags }) {
  const firstVariant = shopifyProduct.variants?.[0];
  const price = Number(firstVariant?.price ?? 0);
  const sku = String(firstVariant?.sku || '').trim();

  const prompt = `You are an objective mobility-equipment reviewer writing for WheelchairPicks.
Using ONLY the verified Mobility Department product data below, generate a single JSON object matching our exact schema.
STRICT RULES:
- Never fabricate numbers, weights, ranges, or warranty terms that are not present in the source data.
- Write natural, balanced, concise English matching a trusted consumer buying guide.
- "category" MUST be one of: ${JSON.stringify(validCategories)}.
- "tags" MUST contain ONLY slugs from: ${JSON.stringify(validTags)}.
- "rating" must be a realistic number between 8.2 and 9.5 (1 decimal place).
- "pros" (3-4 items), "cons" (2 items), "notFor" (2 items), "keySpecs" (exactly 3 concise items with optional numericValue & unitType in "weight" | "length" | "distance").
- For "specs", include numeric values (numbers, not strings) for any of these keys that exist in the data: weightLbs, capacityLbs, rangeMiles, seatWidthIn, foldedWidthIn, turningRadiusIn, groundClearanceIn; plus string keys where available: motor, battery, frame, unfoldedDims, foldedDims, wheels, warranty.
- Do NOT include HTML tags in any string.

Return ONLY valid JSON with this exact shape:
{
  "id": "short-kebab-slug",
  "modelCode": "SHORT-SKU-OR-CODE",
  "name": "Clean Product Name",
  "brand": "Brand Name",
  "category": "one-of-valid-categories",
  "imageAlt": "Descriptive alt text for the wheelchair",
  "rating": 9.0,
  "badge": "Short 2-4 word award badge",
  "summary": "2-3 concise factual sentences (may use \\n\\n for 2 short paragraphs).",
  "bestFor": "1 clear sentence describing the ideal buyer.",
  "pros": ["...", "...", "..."],
  "cons": ["...", "..."],
  "notFor": ["...", "..."],
  "keySpecs": [
    { "label": "Weight", "value": "25 lbs", "numericValue": 25, "unitType": "weight" },
    { "label": "Capacity", "value": "300 lbs", "numericValue": 300, "unitType": "weight" },
    { "label": "Range", "value": "15 mi", "numericValue": 15, "unitType": "distance" }
  ],
  "specs": {},
  "tags": ["..."]
}

SOURCE PRODUCT DATA:
${JSON.stringify(
  {
    handle: shopifyProduct.handle,
    title: shopifyProduct.title,
    brand: shopifyProduct.vendor,
    productType: shopifyProduct.product_type,
    price,
    sku,
    tags: shopifyProduct.tags,
    variants: (shopifyProduct.variants ?? []).slice(0, 8).map((v) => ({ title: v.title, price: v.price, sku: v.sku })),
    extractedSpecs,
    description: cleanDescription.slice(0, 5000),
  },
  null,
  2,
)}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errBody.slice(0, 300)}`);
  }

  const payload = await res.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API returned an empty response.');
  }

  const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleanedJson);
}

function finalizeProduct({ generated, shopifyProduct, localImages, existingProducts, validCategories, validTags }) {
  const categorySet = new Set(validCategories);
  const tagSet = new Set(validTags);
  const existingIds = new Set(existingProducts.map((p) => p.id));

  const price = Number(shopifyProduct.variants?.[0]?.price ?? 0);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('Invalid product price.');
  }

  let id = slugify(generated.id || shopifyProduct.handle);
  if (!id || existingIds.has(id)) {
    id = slugify(shopifyProduct.handle);
  }
  if (!id || existingIds.has(id)) {
    id = `${id || 'wheelchair'}-${shopifyProduct.id}`;
  }

  const category = categorySet.has(generated.category) ? generated.category : 'electric-power';

  // Filter tags to valid slugs and enforce accurate price-bracket tag
  const filteredTags = (Array.isArray(generated.tags) ? generated.tags : [])
    .map(String)
    .filter((t) => tagSet.has(t) && !['under-1000', '1000-2500', 'over-2500'].includes(t));

  const priceTag = price < 1000 ? 'under-1000' : price <= 2500 ? '1000-2500' : 'over-2500';
  if (tagSet.has(priceTag)) filteredTags.unshift(priceTag);

  const weightNum = typeof generated.specs?.weightLbs === 'number' ? generated.specs.weightLbs : null;
  if (weightNum !== null && weightNum <= 25 && tagSet.has('under-25-lbs') && !filteredTags.includes('under-25-lbs')) {
    filteredTags.push('under-25-lbs');
  }
  const capNum = typeof generated.specs?.capacityLbs === 'number' ? generated.specs.capacityLbs : null;
  if (capNum !== null && capNum >= 400 && tagSet.has('bariatric-400-plus') && !filteredTags.includes('bariatric-400-plus')) {
    filteredTags.push('bariatric-400-plus');
  }

  const cleanList = (arr, fallback) => {
    const out = (Array.isArray(arr) ? arr : []).map((x) => stripHtml(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    return out.length > 0 ? out : fallback;
  };

  const keySpecs = (Array.isArray(generated.keySpecs) ? generated.keySpecs : [])
    .slice(0, 3)
    .map((s) => {
      const item = {
        label: stripHtml(s?.label).trim(),
        value: stripHtml(s?.value).trim(),
      };
      if (typeof s?.numericValue === 'number' && Number.isFinite(s.numericValue)) {
        item.numericValue = s.numericValue;
      }
      if (['weight', 'length', 'distance'].includes(s?.unitType)) {
        item.unitType = s.unitType;
      }
      return item;
    })
    .filter((s) => s.label && s.value);

  const specs = {};
  for (const [k, v] of Object.entries(generated.specs ?? {})) {
    if (typeof v === 'number' && Number.isFinite(v)) specs[k] = v;
    else if (typeof v === 'string' && v.trim()) specs[k] = stripHtml(v).trim();
  }

  const affiliateUrl = buildAffiliateUrl(shopifyProduct.handle);
  const name = stripHtml(generated.name || shopifyProduct.title).trim();
  const brand = stripHtml(generated.brand || shopifyProduct.vendor || 'Mobility Department').trim();
  const rating = Math.max(7.5, Math.min(9.6, Number(Number(generated.rating || 8.9).toFixed(1))));

  if (!name || !generated.summary || !generated.bestFor) {
    throw new Error('Generated review is missing required fields (name, summary, or bestFor).');
  }

  return {
    id,
    modelCode: stripHtml(generated.modelCode || shopifyProduct.variants?.[0]?.sku || id.toUpperCase()).slice(0, 24),
    name,
    brand,
    category,
    image: localImages[0],
    images: localImages,
    imageAlt: stripHtml(generated.imageAlt || name).trim(),
    price,
    rating,
    badge: stripHtml(generated.badge || 'Editor Pick').trim(),
    summary: stripHtml(generated.summary).trim(),
    bestFor: stripHtml(generated.bestFor).trim(),
    pros: cleanList(generated.pros, ['Verified manufacturer specifications from Mobility Department']),
    cons: cleanList(generated.cons, ['Check dimensions carefully against home doorways and trunk space']),
    notFor: cleanList(generated.notFor, ['Users needing different seat dimensions or capacity than listed']),
    keySpecs: keySpecs.length > 0 ? keySpecs : [{ label: 'Price', value: `$${price}` }],
    specs,
    tags: [...new Set(filteredTags)],
    affiliateUrl,
    affiliate: {
      merchant: 'Mobility Department',
      url: affiliateUrl,
    },
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('[error] GEMINI_API_KEY environment variable is not set. Exiting safely without changes.');
    setGithubOutput('added', 'false');
    process.exit(1);
  }

  const existingProducts = JSON.parse(readFileSync(PRODUCTS_FILE, 'utf8'));
  const validCategories = JSON.parse(readFileSync(CATEGORIES_FILE, 'utf8')).map((c) => c.slug);
  const validTags = JSON.parse(readFileSync(TAGS_FILE, 'utf8')).map((t) => t.slug);

  console.log(`Loaded ${existingProducts.length} existing products. Scanning Mobility Department for 1 new wheelchair...`);
  const candidate = await discoverNewProduct(existingProducts);
  if (!candidate) {
    console.log('No new qualifying wheelchair found. Exiting safely without changes.');
    setGithubOutput('added', 'false');
    return;
  }

  console.log(`Found candidate: "${candidate.title}" (handle: ${candidate.handle}, $${candidate.variants?.[0]?.price})`);

  const { savedPublic, savedAbs } = await downloadImages(candidate.handle, candidate.images);
  if (savedPublic.length === 0) {
    console.error('[error] Could not download any product images. Exiting safely without modifying products.json.');
    setGithubOutput('added', 'false');
    process.exit(1);
  }

  try {
    const cleanDescription = stripHtml(candidate.body_html);
    const extractedSpecs = extractSpecs(candidate.body_html);

    console.log(`Generating English review with ${GEMINI_MODEL}...`);
    const generated = await generateReviewWithGemini({
      apiKey,
      shopifyProduct: candidate,
      cleanDescription,
      extractedSpecs,
      validCategories,
      validTags,
    });

    const newProduct = finalizeProduct({
      generated,
      shopifyProduct: candidate,
      localImages: savedPublic,
      existingProducts,
      validCategories,
      validTags,
    });

    const updatedList = [...existingProducts, newProduct];
    // Validate JSON serialization before writing
    const serialized = `${JSON.stringify(updatedList, null, 2)}\n`;
    JSON.parse(serialized);
    writeFileSync(PRODUCTS_FILE, serialized, 'utf8');

    console.log(`✓ Added "${newProduct.name}" (${newProduct.id}) to src/data/products.json.`);
    console.log(`  Images: ${newProduct.images.join(', ')}`);
    console.log(`  Affiliate URL: ${newProduct.affiliateUrl}`);

    setGithubOutput('added', 'true');
    setGithubOutput('product_id', newProduct.id);
    setGithubOutput('product_name', newProduct.name);
    setGithubOutput('product_price', String(newProduct.price));
    setGithubOutput('product_category', newProduct.category);
    setGithubOutput('affiliate_url', newProduct.affiliateUrl);
  } catch (err) {
    console.error(`[error] Failed to generate/save review: ${err.message}`);
    cleanupFiles(savedAbs);
    setGithubOutput('added', 'false');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[fatal]', err);
  setGithubOutput('added', 'false');
  process.exit(1);
});
