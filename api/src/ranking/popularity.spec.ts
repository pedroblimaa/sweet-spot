import { popularityScore } from './popularity.js';

describe('popularityScore', () => {
  it.each([
    [-100, 0],
    [0, 0],
    [10, 0],
    [100, 20],
    [1_000, 40],
    [10_000, 60],
    [100_000, 80],
    [1_000_000, 100],
    [5_000_000, 100],
  ])('rates %i reviews as %i/100', (count, expected) => {
    expect(popularityScore(count)).toBeCloseTo(expected);
  });

  it('gives the same additional reviews less influence on already popular games', () => {
    const smallerGameGain = popularityScore(20_000) - popularityScore(10_000);
    const largerGameGain = popularityScore(110_000) - popularityScore(100_000);
    expect(smallerGameGain).toBeGreaterThan(largerGameGain);
  });
});
