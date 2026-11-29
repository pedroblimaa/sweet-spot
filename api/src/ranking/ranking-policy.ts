/** Each factor contributes this share of the final 0–100 score. */
export const RANKING_WEIGHTS = {
  metacritic: 0.3,
  steam: 0.3,
  popularity: 0.15,
  discount: 0.25,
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
