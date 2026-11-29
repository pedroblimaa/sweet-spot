import { RECENCY_POLICY } from './ranking-policy.js';

/** Null preserves the distinction between an unknown release year and an old game. */
export function recencyScore(releaseYear: number | null, currentYear: number): number | null {
  if (releaseYear === null || !Number.isInteger(releaseYear) || releaseYear <= 0) return null;
  const age = Math.max(0, currentYear - releaseYear);
  return 100 * 0.5 ** (age / RECENCY_POLICY.halfLifeYears);
}
