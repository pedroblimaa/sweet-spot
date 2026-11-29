/** Shares of the final 0–100 score. Missing factors earn zero; their shares are not reassigned. */
export const RANKING_WEIGHTS = {
  metacritic: 0.25,
  steam: 0.25,
  popularity: 0.15,
  discount: 0.25,
  recency: 0.1,
} as const;

export const STEAM_REVIEW_POLICY = {
  minimumCount: 200,
  confidenceZ: 1.96,
} as const;

/** Each tenfold increase adds 20 points, capped at one million reviews. */
export const POPULARITY_SCALE = {
  floorCount: 10,
  ceilingCount: 1_000_000,
} as const;

/** Smooth decay: full recency at release, half after five years. */
export const RECENCY_POLICY = {
  halfLifeYears: 5,
  unknownYearScore: 0,
} as const;
