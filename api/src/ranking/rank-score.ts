import type { RankBreakdown } from '../deals/deal.contract.js';
import { round1 } from './quality.js';

/** Quality at or below this adds nothing; 100 adds everything. */
const QUALITY_FLOOR = 60;
/** Below 1, the gap between an 80 and a 95 shrinks, so a great price can lift a good game. */
const QUALITY_CURVE = 0.75;
/** How much "close to the all-time low" counts against the plain discount. */
const HISTORY_WEIGHT = 0.6;
/** Within 2% of the all-time low counts as being at it. */
const AT_LOW_RATIO = 0.98;

/**
 * Score = quality × deal. A 95 at 5% off and a 70 at 90% off both land low;
 * a great game at or near its all-time low lands on top.
 *
 * @param historyRatio all-time low ÷ current price (1 = at the low), or null when unknown.
 */
export function rankScore(qualityScore: number, cutPercent: number, historyRatio: number | null): RankBreakdown {
  const quality = clamp01((qualityScore - QUALITY_FLOOR) / (100 - QUALITY_FLOOR)) ** QUALITY_CURVE;
  const cut = clamp01(cutPercent / 100);
  const ratio = historyRatio === null ? null : clamp01(historyRatio);
  const deal = ratio === null ? cut : (1 - HISTORY_WEIGHT) * cut + HISTORY_WEIGHT * ratio;

  return {
    score: round1(100 * quality * deal),
    quality: round3(quality),
    deal: round3(deal),
    historyRatio: ratio === null ? null : round3(ratio),
  };
}

export const isAtHistoricalLow = (historyRatio: number | null): boolean =>
  historyRatio !== null && historyRatio >= AT_LOW_RATIO;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const round3 = (value: number): number => Math.round(value * 1000) / 1000;
