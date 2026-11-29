import { POPULARITY_SCALE } from './ranking-policy.js';

/** Accumulated popularity, with diminishing returns so large games cannot dominate. */
export function popularityScore(reviewCount: number): number {
  const { floorCount, ceilingCount } = POPULARITY_SCALE;
  const count = Math.min(ceilingCount, Math.max(floorCount, reviewCount));
  return (100 * Math.log10(count / floorCount)) / Math.log10(ceilingCount / floorCount);
}
