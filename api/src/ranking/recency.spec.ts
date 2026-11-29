import { recencyScore } from './recency.js';

describe('recencyScore', () => {
  it.each([
    [2026, 100],
    [2021, 50],
    [2016, 25],
    [2011, 12.5],
  ])('rates a %i release as %f/100 in 2026', (releaseYear, expected) => {
    expect(recencyScore(releaseYear, 2026)).toBeCloseTo(expected);
  });

  it('ages the same game when the current year changes', () => {
    expect(recencyScore(2025, 2027)).toBeLessThan(recencyScore(2025, 2026)!);
  });

  it('does not reward future dates beyond a current-year release', () => {
    expect(recencyScore(2028, 2026)).toBe(100);
  });

  it.each([null, 0, -1, 2025.5, Number.NaN])('keeps an unknown or invalid year (%s) unknown', (year) => {
    expect(recencyScore(year, 2026)).toBeNull();
  });
});
