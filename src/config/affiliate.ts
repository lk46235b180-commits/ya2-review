/**
 * Centralized Affiliate Configuration
 * ---------------------------------------------------------------------------
 * Add your Amazon Associates tracking ID below (e.g. 'rollsavvy-20').
 * Every Amazon link routed through `/go/[id]/` will automatically append
 * `?tag=<amazonTag>` at build time and during client-side redirects.
 */
export const AFFILIATE_CONFIG = {
  /** Amazon Associates tracking ID (leave '' until you have one). */
  amazonTag: '',

  /** Optional UTM parameters appended to non-Amazon outbound retailer links. */
  defaultUtmParams: {
    utm_source: 'rollsavvy',
    utm_medium: 'affiliate',
  } as Record<string, string>,

  /** Redirect delay in seconds on `/go/[id]/`. 0 = immediate redirect. */
  redirectDelay: 0,
};

/** Returns true if the URL belongs to an Amazon storefront domain. */
export function isAmazonUrl(rawUrl: string): boolean {
  try {
    return /(^|\.)amazon\./i.test(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

/**
 * Builds the final outbound affiliate URL:
 * - Amazon URLs receive `tag` from `AFFILIATE_CONFIG.amazonTag` (when set).
 * - Non-Amazon URLs receive `defaultUtmParams` plus optional `utm_campaign`.
 */
export function buildAffiliateUrl(rawUrl: string, subId?: string): string {
  try {
    const url = new URL(rawUrl);
    if (isAmazonUrl(rawUrl)) {
      const tag = AFFILIATE_CONFIG.amazonTag.trim();
      if (tag) {
        url.searchParams.set('tag', tag);
      }
      return url.toString();
    }

    for (const [k, v] of Object.entries(AFFILIATE_CONFIG.defaultUtmParams)) {
      if (!url.searchParams.has(k)) url.searchParams.set(k, v);
    }
    if (subId) url.searchParams.set('utm_campaign', subId);
    return url.toString();
  } catch {
    return rawUrl;
  }
}

