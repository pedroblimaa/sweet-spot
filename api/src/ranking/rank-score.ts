import type {
  Quality,
  RankBreakdown,
  RankedDeal,
} from '../deals/deal.contract.js';
import { qualityCoverage, round1 } from './quality.js';
import { popularityScore } from './popularity.js';
import { RANKING_WEIGHTS, RECENCY_POLICY } from './ranking-policy.js';
import { recencyScore } from './recency.js';

/** Within 2% of the all-time low counts as being at it. */
const AT_LOW_RATIO = 0.98;

export interface RankInput {
  rating: Quality;
  cutPercent: number;
  /** All-time low ÷ current price, in the same currency and market. */
  historyRatio: number | null;
  releaseYear: number | null;
  currentYear: number;
}

/**
 * Quality holds the Metacritic/Steam blend; popularity, discount and recency add their
 * own shares. Price history never changes the score, only the tie-break order.
 */
export function rankScore({
  rating,
  cutPercent,
  historyRatio,
  releaseYear,
  currentYear,
}: RankInput): RankBreakdown {
  const quality = clamp01(rating.score / 100) * qualityCoverage(rating);
  const popularity = popularityScore(rating.players?.count ?? 0) / 100;
  const cut = clamp01(cutPercent / 100);
  const ratio = historyRatio === null ? null : clamp01(historyRatio);
  const qualityWeight = RANKING_WEIGHTS.metacritic + RANKING_WEIGHTS.steam;
  const recency = recencyScore(releaseYear, currentYear);
  const recencyShare = (recency ?? RECENCY_POLICY.unknownYearScore) / 100;
  const score =
    qualityWeight * quality +
    RANKING_WEIGHTS.popularity * popularity +
    RANKING_WEIGHTS.discount * cut +
    RANKING_WEIGHTS.recency * recencyShare;

  return {
    score: round1(100 * score),
    quality: round3(quality),
    popularity: round3(popularity),
    deal: round3(cut),
    recency: recency === null ? null : round3(recencyShare),
    historyRatio: ratio === null ? null : round3(ratio),
  };
}

type RankableDeal = Pick<RankedDeal, 'id' | 'rank'>;

/** A known, closer historical low wins ties; the id keeps remaining ties stable. */
export function compareRankedDeals(a: RankableDeal, b: RankableDeal): number {
  return (
    b.rank.score - a.rank.score ||
    (b.rank.historyRatio ?? -1) - (a.rank.historyRatio ?? -1) ||
    a.id.localeCompare(b.id)
  );
}

export const isAtHistoricalLow = (historyRatio: number | null): boolean =>
  historyRatio !== null && historyRatio >= AT_LOW_RATIO;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const round3 = (value: number): number => Math.round(value * 1000) / 1000;
