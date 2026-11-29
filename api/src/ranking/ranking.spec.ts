import { rateQuality, wilsonLowerBound } from './quality.js';
import { isAtHistoricalLow, rankScore } from './rank-score.js';
import { editionKey, isExtraContent } from './titles.js';

describe('wilsonLowerBound', () => {
  it('trusts many reviews more than a few perfect ones', () => {
    expect(wilsonLowerBound(94, 200_000)).toBeGreaterThan(wilsonLowerBound(98, 50));
  });

  it('stays close to the raw share with huge counts', () => {
    expect(wilsonLowerBound(92, 1_000_000)).toBeCloseTo(92, 0);
  });
});

describe('rateQuality', () => {
  const base = { metacritic: null, steamPercent: null, steamCount: 0, steamLabel: null };

  it('returns null without any usable score', () => {
    expect(rateQuality(base)).toBeNull();
    expect(rateQuality({ ...base, steamPercent: 99, steamCount: 20 })).toBeNull();
  });

  it('uses Metacritic alone when Steam reviews are missing', () => {
    expect(rateQuality({ ...base, metacritic: 88 })?.score).toBe(88);
  });

  it('asks a Steam-only game for about 90% to clear an 80 cut', () => {
    expect(rateQuality({ ...base, steamPercent: 92, steamCount: 50_000 })!.score).toBeGreaterThanOrEqual(80);
    expect(rateQuality({ ...base, steamPercent: 86, steamCount: 50_000 })!.score).toBeLessThan(80);
  });
});

describe('rankScore', () => {
  it('sinks a great game at a tiny discount below a good game at its all-time low', () => {
    const greatAt5 = rankScore(95, 5, 0.3);
    const goodAtLow = rankScore(82, 70, 1);
    expect(goodAtLow.score).toBeGreaterThan(greatAt5.score);
  });

  it('prefers the same discount when it is the all-time low', () => {
    expect(rankScore(85, 50, 1).score).toBeGreaterThan(rankScore(85, 50, 0.4).score);
  });

  it('falls back to the plain discount without history', () => {
    expect(rankScore(100, 60, null).deal).toBe(0.6);
  });

  it('clamps a stale history above the current price', () => {
    expect(rankScore(90, 50, 1.4).historyRatio).toBe(1);
    expect(isAtHistoricalLow(0.99)).toBe(true);
    expect(isAtHistoricalLow(0.9)).toBe(false);
  });
});

describe('titles', () => {
  it('collapses editions of one game', () => {
    expect(editionKey('The Witcher 3: Wild Hunt - Game of the Year Edition')).toBe(editionKey('The Witcher 3: Wild Hunt'));
    expect(editionKey('DOOM Eternal Deluxe Edition')).toBe(editionKey('DOOM Eternal'));
  });

  it('keeps titles that start with an edition word', () => {
    expect(editionKey('Ultimate Chicken Horse')).toBe('ultimate chicken horse');
  });

  it('spots add-ons', () => {
    expect(isExtraContent('Hades Original Soundtrack')).toBe(true);
    expect(isExtraContent('Hades')).toBe(false);
  });
});
