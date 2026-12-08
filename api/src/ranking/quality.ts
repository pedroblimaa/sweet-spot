import type { PlayerRating, Quality } from '../deals/deal.contract.js';
import { RANKING_WEIGHTS, STEAM_REVIEW_POLICY } from './ranking-policy.js';

export interface QualityInput {
  metacritic: number | null;
  /** Steam or PS Store player reviews, whichever the platform has. */
  players: PlayerRating | null;
}

/**
 * Lower bound of the Wilson score interval, in percent: the positive share we
 * can be 95% sure of given the review count. 98% of 50 reviews scores below
 * 94% of 200 000.
 */
export function wilsonLowerBound(
  percentPositive: number,
  reviewCount: number,
): number {
  if (reviewCount <= 0) return 0;
  const p = percentPositive / 100;
  const n = reviewCount;
  const z2 = STEAM_REVIEW_POLICY.confidenceZ ** 2;
  const centre = p + z2 / (2 * n);
  const margin =
    STEAM_REVIEW_POLICY.confidenceZ *
    Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return (100 * (centre - margin)) / (1 + z2 / n);
}

/** Only enough player reviews count; fewer than the policy minimum are ignored. */
export function hasEnoughPlayerReviews(
  players: PlayerRating | null,
): players is PlayerRating {
  return !!players && players.count >= STEAM_REVIEW_POLICY.minimumCount;
}

/** Null when the game has neither a Metacritic score nor enough player reviews. */
export function rateQuality(input: QualityInput): Quality | null {
  const { metacritic, players } = input;
  const reviews = hasEnoughPlayerReviews(players)
    ? wilsonLowerBound(players.percentPositive, players.count)
    : null;

  let score: number;
  if (metacritic !== null && reviews !== null) {
    const { metacritic: metacriticWeight, steam: playersWeight } =
      RANKING_WEIGHTS;
    score =
      (metacriticWeight * metacritic + playersWeight * reviews) /
      (metacriticWeight + playersWeight);
  } else if (metacritic !== null) {
    score = metacritic;
  } else if (reviews !== null) {
    score = reviews;
  } else {
    return null;
  }

  return { score: round1(score), metacritic, players };
}

/** Available ratings keep their own shares; missing ratings contribute zero to the ranking. */
export function qualityCoverage(input: QualityInput): number {
  const metacritic = input.metacritic === null ? 0 : RANKING_WEIGHTS.metacritic;
  const players = hasEnoughPlayerReviews(input.players)
    ? RANKING_WEIGHTS.steam
    : 0;
  return (
    (metacritic + players) /
    (RANKING_WEIGHTS.metacritic + RANKING_WEIGHTS.steam)
  );
}

/** Keep binary floating-point noise from rounding a half-tenth down. */
export const round1 = (value: number): number =>
  Math.round((value + Math.abs(value) * Number.EPSILON) * 10) / 10;
