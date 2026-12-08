import { Injectable } from '@nestjs/common';
import { load } from 'cheerio';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { createLimiter, fetchText } from '../../common/http/fetch-json.js';

export interface ImportedMinimum {
  cents: number;
  lowestAt: string;
  sourceUrl: string;
}

/** Throws unless the address is a PSprices Brazil game page; checked before saving a mapping and before fetching. */
export function assertPspricesUrl(url: string): void {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'psprices.com' ||
    !/^\/region-br\/game\/\d+\/[a-z0-9-]+\/?$/.test(parsed.pathname)
  )
    throw new Error('History source must be a PSprices Brazil game page');
}

/** Only an explicitly mapped public BR page is used; charts and restricted endpoints are never queried. */
@Injectable()
export class PspricesClient {
  private readonly cache = new TtlCache<ImportedMinimum | null>(7 * 24 * HOUR);
  private readonly limit = createLimiter(1, 500);

  minimum(url: string, productId: string): Promise<ImportedMinimum | null> {
    assertPspricesUrl(url);
    return this.cache.getOrLoad(`${productId}:${url}`, () =>
      this.limit(async () =>
        parseImportedMinimum(await fetchText(url), productId, url),
      ),
    );
  }
}

export function parseImportedMinimum(
  html: string,
  productId: string,
  sourceUrl: string,
): ImportedMinimum | null {
  const $ = load(html);
  const matchesProduct = $('a[href]')
    .toArray()
    .some((a) => linksToProduct($(a).attr('href'), productId));
  const structuredProduct = $('script[type="application/ld+json"]')
    .toArray()
    .some((script) => declaresBrazilianSku($(script).text(), productId));
  if (!matchesProduct && !structuredProduct) return null;
  // Limit the extraction to Overview so current prices and charts cannot be mistaken for a minimum.
  const text =
    $('[data-test-id="spec-row-lowest-price"]').text() ||
    $('#game-about').text();
  const match = text.match(
    /Lowest price\s*R\$\s*([\d.,]+)\s+([A-Z][a-z]{2})\.?\s+(\d{1,2}),?\s+(20\d{2})/,
  );
  if (!match) return null;
  const amount = Number(match[1].replace(/\./g, '').replace(',', '.'));
  const stamp = Date.parse(`${match[2]} ${match[3]}, ${match[4]} 12:00:00 GMT`);
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !Number.isFinite(stamp) ||
    stamp > Date.now()
  )
    return null;
  return {
    cents: Math.round(amount * 100),
    lowestAt: new Date(stamp).toISOString(),
    sourceUrl,
  };
}

/** The page links to this exact product on the Brazilian PS Store. */
function linksToProduct(href: string | undefined, productId: string): boolean {
  if (!href) return false;
  try {
    const url = new URL(href, 'https://psprices.com');
    return (
      url.hostname === 'store.playstation.com' &&
      url.pathname === `/pt-br/product/${productId}`
    );
  } catch {
    return false;
  }
}

/** The page's structured data names this SKU with a price in reais. */
function declaresBrazilianSku(json: string, productId: string): boolean {
  try {
    const record = JSON.parse(json) as {
      sku?: string;
      offers?: { priceCurrency?: string };
    };
    return record.sku === productId && record.offers?.priceCurrency === 'BRL';
  } catch {
    return false;
  }
}
