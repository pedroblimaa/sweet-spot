import { qualityCoverage, rateQuality, wilsonLowerBound } from './quality.js';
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
  const base = {
    metacritic: null,
    steamPercent: null,
    steamCount: 0,
    steamLabel: null,
  };

  it('returns null without any usable score', () => {
    expect(rateQuality(base)).toBeNull();
    expect(rateQuality({ ...base, steamPercent: 99, steamCount: 20 })).toBeNull();
  });

  it('uses Metacritic alone when Steam reviews are missing', () => {
    expect(rateQuality({ ...base, metacritic: 88 })?.score).toBe(88);
  });

  it('uses Steam on its own scale when Metacritic is missing', () => {
    expect(rateQuality({ ...base, steamPercent: 86, steamCount: 50_000 })!.score).toBe(85.7);
  });

  it('balances Metacritic and trusted Steam reviews equally', () => {
    expect(
      rateQuality({
        ...base,
        metacritic: 80,
        steamPercent: 100,
        steamCount: 200,
      })!.score,
    ).toBe(89.1);
  });

  it('ignores a Steam percentage below the minimum review count', () => {
    expect(
      rateQuality({
        ...base,
        metacritic: 80,
        steamPercent: 100,
        steamCount: 199,
      })!.score,
    ).toBe(80);
  });
});

describe('qualityCoverage', () => {
  const both = { metacritic: 90, steamPercent: 95, steamCount: 200, steamLabel: null };

  it('preserves the full quality share when both ratings are available', () => {
    expect(qualityCoverage(both)).toBe(1);
  });

  it('removes a missing Metacritic share without changing the filter rating', () => {
    const steamOnly = { ...both, metacritic: null };
    expect(qualityCoverage(steamOnly)).toBe(0.5);
    expect(rateQuality(steamOnly)!.score).toBeGreaterThan(80);
  });

  it('removes the Steam share below its review threshold', () => {
    expect(qualityCoverage({ ...both, steamCount: 199 })).toBe(0.5);
  });

  it('gives no quality share when neither rating is usable', () => {
    expect(qualityCoverage({ ...both, metacritic: null, steamCount: 199 })).toBe(0);
  });
});

describe('titles', () => {
  it('collapses editions of one game', () => {
    expect(editionKey('The Witcher 3: Wild Hunt - Game of the Year Edition')).toBe(
      editionKey('The Witcher 3: Wild Hunt'),
    );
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
