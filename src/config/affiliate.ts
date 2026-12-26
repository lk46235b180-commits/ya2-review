/**
 * Centralized Affiliate Configuration (Mobility Department — Shopify)
 * ---------------------------------------------------------------------------
 * Every outbound Mobility Department product link routed through `/go/[id]/`
 * or fetched by `scripts/fetch-products.mjs` uses `affParam` + `affValue`
 * (`?aff=340`) automatically.
 */
export const AFFILIATE_CONFIG = {
  partnerName: 'Mobility Department',
  storeBaseUrl: 'https://mobilitydepartment.com',
  affParam: 'aff',
  affValue: '340',
  /** Redirect delay in seconds on `/go/[id]/`. 0 = immediate redirect. */
  redirectDelay: 0,
};

/**
 * Ensures the affiliate parameter (`?aff=340`) is attached to the target URL
 * without duplicating or clobbering existing query parameters.
 */
export function buildAffiliateUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (AFFILIATE_CONFIG.affParam && AFFILIATE_CONFIG.affValue) {
      url.searchParams.set(AFFILIATE_CONFIG.affParam, AFFILIATE_CONFIG.affValue);
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}
