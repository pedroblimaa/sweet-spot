import type { Quality } from '../deals/deal.contract.js';

/** Below this many reviews the Steam percentage is too noisy to use. */
const MIN_STEAM_REVIEWS = 200;
/**
 * Steam percentages run about ten points above Metacritic for the same game;
 * subtracting this puts both on one scale, so an 80 cut asks a Steam-only
 * game for roughly 90% positive.
 */
const STEAM_TO_METACRITIC_OFFSET = 10;
const METACRITIC_WEIGHT = 0.6;
const Z_95 = 1.96;

export interface QualityInput {
  metacritic: number | null;
  steamPercent: number | null;
  steamCount: number;
  steamLabel: string | null;
}

/**
 * Lower bound of the Wilson score interval, in percent: the positive share we
 * can be 95% sure of given the review count. 98% of 50 reviews scores below
 * 94% of 200 000.
 */
export function wilsonLowerBound(percentPositive: number, reviewCount: number): number {
  if (reviewCount <= 0) return 0;
  const p = percentPositive / 100;
  const n = reviewCount;
  const z2 = Z_95 * Z_95;
  const centre = p + z2 / (2 * n);
  const margin = Z_95 * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return (100 * (centre - margin)) / (1 + z2 / n);
}

/** Null when the game has neither a Metacritic score nor enough Steam reviews. */
export function rateQuality(input: QualityInput): Quality | null {
  const steam =
    input.steamPercent !== null && input.steamCount >= MIN_STEAM_REVIEWS
      ? wilsonLowerBound(input.steamPercent, input.steamCount) - STEAM_TO_METACRITIC_OFFSET
      : null;

  let score: number;
  if (input.metacritic !== null && steam !== null) {
    score = METACRITIC_WEIGHT * input.metacritic + (1 - METACRITIC_WEIGHT) * steam;
  } else if (input.metacritic !== null) {
    score = input.metacritic;
  } else if (steam !== null) {
    score = steam;
  } else {
    return null;
  }

  return {
    score: round1(score),
    metacritic: input.metacritic,
    steamPercent: input.steamPercent,
    steamCount: input.steamCount,
    steamLabel: input.steamLabel,
  };
}

export const round1 = (value: number): number => Math.round(value * 10) / 10;
