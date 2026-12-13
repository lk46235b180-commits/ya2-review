/**
 * Text sanitization utilities.
 * Every product description, spec value, or imported copy passes through `cleanText`
 * before rendering so raw HTML tags (e.g. <span style="...">) or double-encoded
 * HTML entities (&amp;nbsp;, &mdash;) never leak into the UI.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·',
  copy: '©', reg: '®', trade: '™', deg: '°', times: '×', divide: '÷',
  plusmn: '±', le: '≤', ge: '≥', euro: '€', yen: '¥', pound: '£', cent: '¢',
  sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', micro: 'µ',
};

function safeFromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  if (code >= 0xd800 && code <= 0xdfff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** Decodes named and numeric HTML entities (&amp;, &#39;, &#x2014;, &mdash;, etc.). */
export function decodeEntities(input: unknown): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (match, body: string) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const code = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      return safeFromCodePoint(code) || match;
    }
    const named = NAMED_ENTITIES[body] ?? NAMED_ENTITIES[body.toLowerCase()];
    if (named !== undefined && (match.endsWith(';') || ['amp', 'lt', 'gt', 'quot', 'nbsp'].includes(body))) {
      return named;
    }
    return match;
  });
}

/** Strips all HTML tags, comments, and script/style blocks while preserving readable text. */
export function stripHtml(input: unknown): string {
  if (input === null || input === undefined) return '';
  let s = String(input);
  // Up to 3 passes to catch double-encoded markup (&lt;span&gt; -> <span> -> "")
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|iframe|template)[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li|h[1-6]|tr|section|article|blockquote)\s*>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/<\/?[a-z][^<>]*$/i, '');
    s = decodeEntities(s);
    if (s === before || !/<\/?[a-z!]/i.test(s)) break;
  }
  return s;
}

/** Normalizes whitespace while preserving paragraph breaks. */
export function normalizeWhitespace(input: string): string {
  return input
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n\n')
    .trim();
}

/** Primary sanitizer for multi-paragraph copy. */
export function cleanText(input: unknown): string {
  return normalizeWhitespace(stripHtml(input));
}

/** Single-line sanitizer for titles, alt text, meta descriptions, and specs. */
export function cleanInline(input: unknown): string {
  return cleanText(input).replace(/\s*\n+\s*/g, ' ');
}

/** Word-boundary truncation with ellipsis. */
export function truncate(input: unknown, max = 160): string {
  const text = cleanInline(input);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

/** Splits sanitized text into non-empty paragraphs. */
export function toParagraphs(input: unknown): string[] {
  return cleanText(input)
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Generates a clean URL slug. */
export function slugify(input: unknown): string {
  return cleanInline(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
