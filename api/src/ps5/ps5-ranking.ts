import type { HistoryReference, RankedDeal } from '../deals/deal.contract.js';
import type { HistoricalMinimum, PsPrice, StoredProduct } from './ps5.types.js';
import { rateQuality } from '../ranking/quality.js';
import {
  compareRankedDeals,
  isAtHistoricalLow,
  rankScore,
} from '../ranking/rank-score.js';

/** Our own series needs this long before a single unchanged price counts as a historical low. */
export const OBSERVED_LOW_MIN_SPAN_MS = 30 * 24 * 3600_000;
const PS5_DEAL_PREFIX = 'ps5:';

interface PsRankingOptions {
  minScore: number;
  minDiscount: number;
  includePsPlus: boolean;
  limit: number;
  currentYear: number;
  now: string;
}

export function rankPs5(
  products: StoredProduct[],
  minima: HistoricalMinimum[],
  options: PsRankingOptions,
): RankedDeal[] {
  const ranked = products
    .flatMap((product): RankedDeal[] => {
      const quality = rateQuality({
        metacritic: product.metacritic,
        players: product.players,
      });
      if (!quality || quality.score < options.minScore) return [];
      const price = bestEligiblePrice(product, options);
      if (!price || price.discount < options.minDiscount) return [];
      const minimum = minimumFor(minima, product.id, price);
      const historyRatio =
        minimum && price.cents > 0 ? minimum.cents / price.cents : null;
      return [
        {
          ...toPs5Deal(product, price, minimum),
          quality,
          atHistoricalLow:
            !!minimum &&
            hasTrustedLowEvidence(minimum, product.checkedAt) &&
            isAtHistoricalLow(historyRatio),
          rank: rankScore({
            rating: quality,
            cutPercent: price.discount,
            historyRatio,
            releaseYear: product.releaseYear,
            currentYear: options.currentYear,
          }),
        },
      ];
    })
    .sort(compareRankedDeals);
  return onePerConcept(ranked).slice(0, options.limit);
}

/** Cheapest unexpired price the visitor can pay; PS Plus prices only when asked for. */
export function bestEligiblePrice(
  product: StoredProduct,
  options: Pick<PsRankingOptions, 'includePsPlus' | 'now'>,
): PsPrice | undefined {
  return product.prices
    .filter(
      (p) =>
        (options.includePsPlus || p.kind === 'regular') &&
        (!p.endsAt || p.endsAt > options.now),
    )
    .sort((a, b) => a.cents - b.cents || a.kind.localeCompare(b.kind))[0];
}

/** PS Plus prices are compared with the PS Plus history only. */
function minimumFor(
  minima: HistoricalMinimum[],
  productId: string,
  price: PsPrice,
): HistoricalMinimum | undefined {
  return minima.find((m) => m.productId === productId && m.kind === price.kind);
}

/**
 * Whether the minimum is backed by enough history to call a price its low:
 * an imported series, more than one price we observed, or a single price we
 * kept seeing for at least OBSERVED_LOW_MIN_SPAN_MS.
 */
export function hasTrustedLowEvidence(
  minimum: HistoricalMinimum,
  checkedAt: string,
): boolean {
  if (minimum.source === 'psprices' || minimum.observations > 1) return true;
  return (
    Date.parse(checkedAt) - Date.parse(minimum.since) >=
    OBSERVED_LOW_MIN_SPAN_MS
  );
}

function toPs5Deal(
  product: StoredProduct,
  price: PsPrice,
  minimum: HistoricalMinimum | undefined,
): Omit<RankedDeal, 'quality' | 'atHistoricalLow' | 'rank'> {
  return {
    id: ps5DealId(product.conceptId),
    platform: 'ps5',
    title: product.title,
    coverUrl: product.coverUrl,
    coverFallbackUrl: null,
    steamAppId: null,
    releaseYear: product.releaseYear,
    genres: product.genres,
    best: {
      storeKey: 'playstation',
      storeName: 'PlayStation Store',
      price: { amount: price.cents / 100, currency: 'BRL' },
      regular: { amount: price.regularCents / 100, currency: 'BRL' },
      cutPercent: price.discount,
      url: `https://store.playstation.com/pt-br/product/${encodeURIComponent(product.id)}`,
      ...(price.kind === 'ps-plus' ? { subscription: 'ps-plus' as const } : {}),
    },
    otherOffers: [],
    historicalLow: minimum
      ? { amount: minimum.cents / 100, currency: 'BRL' }
      : null,
    history: minimum ? historyReference(minimum) : null,
    keyshop: null,
  };
}

function historyReference(minimum: HistoricalMinimum): HistoryReference {
  return {
    source: minimum.source,
    sourceUrl: minimum.sourceUrl,
    since: minimum.since,
    lowestAt: minimum.lowestAt,
  };
}

/** Deal ids are per concept, so editions of one game share a hidden-list entry. */
export function ps5DealId(conceptId: string): string {
  return `${PS5_DEAL_PREFIX}${conceptId}`;
}

/** Keeps the best-ranked edition of each concept; input must already be sorted. */
function onePerConcept(sorted: RankedDeal[]): RankedDeal[] {
  const seen = new Set<string>();
  return sorted.filter((deal) => {
    if (seen.has(deal.id)) return false;
    seen.add(deal.id);
    return true;
  });
}
