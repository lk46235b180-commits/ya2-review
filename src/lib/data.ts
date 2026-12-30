/**
 * Central wheelchair data layer: loads JSON, sanitizes all strings via cleanText/cleanInline,
 * and validates cross-references at build time so broken IDs or links fail fast.
 */
import categoriesRaw from '../data/categories.json';
import tagsRaw from '../data/tags.json';
import productsRaw from '../data/products.json';
import articlesRaw from '../data/articles.json';
import { cleanInline, cleanText, toParagraphs } from './text';
import { AFFILIATE_CONFIG, buildAffiliateUrl } from '../config/affiliate';

export type Better = 'higher' | 'lower' | null;
export type UnitType = 'weight' | 'length' | 'distance' | 'none';

export interface SpecField {
  key: string;
  label: string;
  unit: string;
  unitType: UnitType;
  better: Better;
}

export interface Faq {
  q: string;
  a: string;
}

export interface Category {
  slug: string;
  name: string;
  shortName: string;
  icon: string;
  description: string;
  specFields: SpecField[];
  faq: Faq[];
}

export type TagGroup = 'price' | 'weight' | 'use-case';

export interface Tag {
  slug: string;
  label: string;
  group: TagGroup;
}

export interface KeySpec {
  label: string;
  value: string;
  numericValue?: number;
  unitType?: UnitType;
}

export interface AffiliateLink {
  merchant: string;
  url: string;
  secondary?: { label: string; url: string };
}

export interface Product {
  id: string;
  modelCode: string;
  name: string;
  brand: string;
  category: string;
  image: string;
  images: string[];
  imageAlt: string;
  price: number;
  rating: number;
  badge: string;
  summary: string;
  summaryParagraphs: string[];
  bestFor: string;
  pros: string[];
  cons: string[];
  notFor: string[];
  keySpecs: KeySpec[];
  specs: Record<string, string | number>;
  tags: string[];
  /** Direct affiliate destination URL (Mobility Department with ?aff=340). */
  affiliateUrl: string;
  affiliate: AffiliateLink;
  updatedAt: string;
}

export type ArticleType = 'ranking' | 'comparison';

export interface ConsideredModel {
  name: string;
  reason: string;
}

export interface Article {
  slug: string;
  type: ArticleType;
  category: string;
  title: string;
  description: string;
  introParagraphs: string[];
  products: string[];
  methodology: { summary: string; criteria: string[]; hours?: number };
  considered: ConsideredModel[];
  faq: Faq[];
  related: string[];
  author: string;
  publishedAt: string;
  updatedAt: string;
}

export const TAG_GROUP_LABELS: Record<TagGroup, string> = {
  price: 'Price Range',
  weight: 'Weight & Portability',
  'use-case': 'Use Case & Environment',
};

/** Universal spec fields used when comparing wheelchairs across multiple categories. */
export const UNIVERSAL_SPEC_FIELDS: SpecField[] = [
  { key: 'weightLbs', label: 'Chair Weight', unit: 'lbs', unitType: 'weight', better: 'lower' },
  { key: 'capacityLbs', label: 'Weight Capacity', unit: 'lbs', unitType: 'weight', better: 'higher' },
  { key: 'seatWidthIn', label: 'Seat Width', unit: 'in', unitType: 'length', better: null },
  { key: 'foldedWidthIn', label: 'Folded Width', unit: 'in', unitType: 'length', better: 'lower' },
  { key: 'rangeMiles', label: 'Battery Range', unit: 'mi', unitType: 'distance', better: 'higher' },
  { key: 'frame', label: 'Frame Material', unit: '', unitType: 'none', better: null },
  { key: 'warranty', label: 'Frame Warranty', unit: '', unitType: 'none', better: null },
];

const cleanList = (list: unknown): string[] =>
  Array.isArray(list) ? list.map(cleanInline).filter(Boolean) : [];

const cleanFaq = (list: unknown): Faq[] =>
  Array.isArray(list)
    ? list
        .map((f: any) => ({ q: cleanInline(f?.q), a: cleanText(f?.a) }))
        .filter((f) => f.q && f.a)
    : [];

const parseUnitType = (v: unknown): UnitType =>
  v === 'weight' || v === 'length' || v === 'distance' ? v : 'none';

const categories: Category[] = (categoriesRaw as any[]).map((c) => ({
  slug: String(c.slug),
  name: cleanInline(c.name),
  shortName: cleanInline(c.shortName ?? c.name),
  icon: String(c.icon ?? ''),
  description: cleanInline(c.description),
  specFields: (c.specFields ?? []).map((f: any) => ({
    key: String(f.key),
    label: cleanInline(f.label),
    unit: cleanInline(f.unit ?? ''),
    unitType: parseUnitType(f.unitType),
    better: f.better === 'higher' || f.better === 'lower' ? f.better : null,
  })),
  faq: cleanFaq(c.faq),
}));

const tags: Tag[] = (tagsRaw as any[]).map((t) => ({
  slug: String(t.slug),
  label: cleanInline(t.label),
  group: t.group as TagGroup,
}));

const products: Product[] = (productsRaw as any[]).map((p) => {
  const specs: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p.specs ?? {})) {
    specs[k] = typeof v === 'number' ? v : cleanInline(v);
  }
  return {
    id: String(p.id),
    modelCode: cleanInline(p.modelCode || p.id.toUpperCase()),
    name: cleanInline(p.name),
    brand: cleanInline(p.brand),
    category: String(p.category),
    image: String(p.image ?? ''),
    images: Array.isArray(p.images) && p.images.length > 0 ? p.images.map(String) : [String(p.image ?? '')].filter(Boolean),
    imageAlt: cleanInline(p.imageAlt || p.name),
    price: Number(p.price) || 0,
    rating: Math.max(0, Math.min(10, Number(p.rating) || 0)),
    badge: cleanInline(p.badge),
    summary: cleanInline(p.summary),
    summaryParagraphs: toParagraphs(p.summary),
    bestFor: cleanInline(p.bestFor),
    pros: cleanList(p.pros),
    cons: cleanList(p.cons),
    notFor: cleanList(p.notFor),
    keySpecs: (p.keySpecs ?? []).slice(0, 3).map((s: any) => ({
      label: cleanInline(s.label),
      value: cleanInline(s.value),
      numericValue: typeof s.numericValue === 'number' ? s.numericValue : undefined,
      unitType: s.unitType ? parseUnitType(s.unitType) : undefined,
    })),
    specs,
    tags: (p.tags ?? []).map(String),
    affiliateUrl: buildAffiliateUrl(String(p.affiliateUrl || p.affiliate?.url || '')),
    affiliate: {
      merchant: cleanInline(p.affiliate?.merchant || AFFILIATE_CONFIG.partnerName),
      url: buildAffiliateUrl(String(p.affiliateUrl || p.affiliate?.url || '')),
      secondary: p.affiliate?.secondary?.url
        ? {
            label: cleanInline(p.affiliate.secondary.label),
            url: buildAffiliateUrl(String(p.affiliate.secondary.url)),
          }
        : undefined,
    },
    updatedAt: String(p.updatedAt ?? ''),
  };
});

const articles: Article[] = (articlesRaw as any[]).map((a) => ({
  slug: String(a.slug),
  type: a.type === 'comparison' ? 'comparison' : 'ranking',
  category: String(a.category),
  title: cleanInline(a.title),
  description: cleanInline(a.description),
  introParagraphs: toParagraphs(a.intro),
  products: (a.products ?? []).map(String),
  methodology: {
    summary: cleanInline(a.methodology?.summary),
    criteria: cleanList(a.methodology?.criteria),
    hours: a.methodology?.hours ? Number(a.methodology.hours) : undefined,
  },
  considered: Array.isArray(a.considered)
    ? a.considered
        .map((c: any) => ({ name: cleanInline(c?.name), reason: cleanInline(c?.reason) }))
        .filter((c: ConsideredModel) => c.name && c.reason)
    : [],
  faq: cleanFaq(a.faq),
  related: (a.related ?? []).map(String),
  author: cleanInline(a.author || 'WheelchairPicks Editorial Team'),
  publishedAt: String(a.publishedAt ?? ''),
  updatedAt: String(a.updatedAt ?? a.publishedAt ?? ''),
}));

// ---------- Build-time data integrity check ----------
(function validate() {
  const errors: string[] = [];
  const dup = (list: string[], label: string) => {
    const seen = new Set<string>();
    for (const x of list) {
      if (seen.has(x)) errors.push(`Duplicate ${label}: "${x}"`);
      seen.add(x);
    }
  };
  dup(categories.map((c) => c.slug), 'category slug');
  dup(tags.map((t) => t.slug), 'tag slug');
  dup(products.map((p) => p.id), 'product id');
  dup(articles.map((a) => a.slug), 'article slug');

  const catSet = new Set(categories.map((c) => c.slug));
  const tagSet = new Set(tags.map((t) => t.slug));
  const prodSet = new Set(products.map((p) => p.id));
  const artSet = new Set(articles.map((a) => a.slug));

  for (const p of products) {
    if (!catSet.has(p.category)) errors.push(`Product "${p.id}": unknown category "${p.category}"`);
    for (const t of p.tags) if (!tagSet.has(t)) errors.push(`Product "${p.id}": unknown tag "${t}"`);
    if (!/^https?:\/\//.test(p.affiliateUrl)) errors.push(`Product "${p.id}": invalid affiliateUrl`);
    if (!p.name) errors.push(`Product "${p.id}": missing name`);
  }
  for (const a of articles) {
    if (a.category !== 'all' && !catSet.has(a.category)) {
      errors.push(`Article "${a.slug}": unknown category "${a.category}"`);
    }
    if (a.products.length === 0) errors.push(`Article "${a.slug}": no products linked`);
    for (const id of a.products) if (!prodSet.has(id)) errors.push(`Article "${a.slug}": unknown product "${id}"`);
    for (const r of a.related) if (!artSet.has(r)) errors.push(`Article "${a.slug}": unknown related article "${r}"`);
  }
  if (errors.length) {
    throw new Error(`Invalid data in src/data/:\n - ${errors.join('\n - ')}`);
  }
})();

// ---------- Queries ----------
const byRating = (a: Product, b: Product) => b.rating - a.rating;

export const getCategories = () => categories;
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug);

export const getTags = () => tags;
export const getTag = (slug: string) => tags.find((t) => t.slug === slug);
export const getTagsByGroup = () =>
  (Object.keys(TAG_GROUP_LABELS) as TagGroup[]).map((group) => ({
    group,
    label: TAG_GROUP_LABELS[group],
    tags: tags.filter((t) => t.group === group),
  }));

export const getProducts = () => [...products].sort(byRating);
export const getProductsInOrder = (limit?: number) => (limit ? products.slice(0, limit) : [...products]);
export const getProduct = (id: string) => products.find((p) => p.id === id);
export const getProductsByCategory = (slug: string) => products.filter((p) => p.category === slug).sort(byRating);
export const getProductsByTag = (slug: string) => products.filter((p) => p.tags.includes(slug)).sort(byRating);
export const getProductsByIds = (ids: string[]) =>
  ids.map((id) => getProduct(id)).filter((p): p is Product => Boolean(p));

export const getUsedTags = (list: Product[]) => {
  const used = new Set(list.flatMap((p) => p.tags));
  return tags.filter((t) => used.has(t.slug));
};

const byUpdatedDesc = (a: Article, b: Article) => b.updatedAt.localeCompare(a.updatedAt);
export const getArticles = () => [...articles].sort(byUpdatedDesc);
export const getArticle = (slug: string) => articles.find((a) => a.slug === slug);
export const getArticlesByType = (type: ArticleType) => getArticles().filter((a) => a.type === type);
export const getArticlesByCategory = (slug: string) => getArticles().filter((a) => a.category === slug);
export const getRelatedArticles = (article: Article, limit = 3) => {
  const explicit = article.related.map((s) => getArticle(s)).filter((a): a is Article => Boolean(a));
  const fill = getArticles().filter((a) => a.slug !== article.slug && !article.related.includes(a.slug));
  return [...explicit, ...fill].slice(0, limit);
};
export const getArticlesForProduct = (id: string) => getArticles().filter((a) => a.products.includes(id));

// ---------- Route helpers ----------
export const articleUrl = (a: Pick<Article, 'slug' | 'type'>) =>
  a.type === 'comparison' ? `/compare/${a.slug}/` : `/best/${a.slug}/`;
export const categoryUrl = (slug: string) => `/types/${slug}/`;
export const tagUrl = (slug: string) => `/use-cases/${slug}/`;
export const reviewUrl = (id: string) => `/reviews/${id}/`;
export const goUrl = (p: Pick<Product, 'id'>, from?: string, alt = false) => {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (alt) qs.set('alt', '1');
  const q = qs.toString();
  return `/go/${p.id}/${q ? `?${q}` : ''}`;
};
