import type { Quality } from '../deals/deal.contract.js';
import { rateQuality } from './quality.js';
import { compareRankedDeals, isAtHistoricalLow, rankScore } from './rank-score.js';

const rating: Quality = {
  score: 90,
  metacritic: 90,
  steamPercent: 95,
  steamCount: 10_000,
  steamLabel: null,
};

describe('rankScore', () => {
  it('combines 60% quality, 15% popularity and 25% discount', () => {
    const rank = rankScore(rating, 80, 1);
    expect(rank.score).toBe(83);
    expect(rank).toMatchObject({ quality: 0.9, popularity: 0.6, deal: 0.8 });
  });

  it('gives Metacritic and Steam 30% each when both are available', () => {
    const low = rateQuality({ ...rating, metacritic: 60 })!;
    const high = rateQuality({ ...rating, metacritic: 80 })!;
    expect(rankScore(high, 80, null).score - rankScore(low, 80, null).score).toBeCloseTo(6);
  });

  it('reassigns a missing Metacritic share to Steam without changing the other weights', () => {
    const steamOnly = rateQuality({
      ...rating,
      metacritic: null,
      steamPercent: 86,
      steamCount: 50_000,
    })!;
    expect(rankScore(steamOnly, 80, null).score).toBe(82.5);
  });

  it('reassigns a missing Steam rating share to Metacritic and gives zero popularity without reviews', () => {
    const metacriticOnly = rateQuality({
      ...rating,
      steamPercent: null,
      steamCount: 0,
    })!;
    expect(rankScore(metacriticOnly, 80, null).score).toBe(74);
  });

  it('lets popularity lift equally rated games at the same discount', () => {
    const niche = rankScore({ ...rating, steamCount: 100 }, 80, 1);
    const popular = rankScore({ ...rating, steamCount: 100_000 }, 80, 1);
    expect(popular.score - niche.score).toBe(9);
  });

  it('caps the popularity advantage so an excellent niche game can still win', () => {
    const niche = rankScore({ ...rating, score: 98, steamCount: 1_000 }, 90, null);
    const popular = rankScore({ ...rating, score: 80, steamCount: 10_000_000 }, 40, null);
    expect(niche.score).toBeGreaterThan(popular.score);
  });

  it('increases the score by five points for twenty more discount points', () => {
    expect(rankScore(rating, 80, null).score - rankScore(rating, 60, null).score).toBe(5);
  });

  it('keeps the score unchanged when price history changes or is missing', () => {
    expect([null, 0.3, 1].map((history) => rankScore(rating, 80, history).score)).toEqual([83, 83, 83]);
  });

  it('bounds discounts and a stale history above the current price', () => {
    expect(rankScore(rating, 120, 1.4)).toMatchObject({
      deal: 1,
      historyRatio: 1,
    });
    expect(rankScore(rating, -20, null).deal).toBe(0);
    expect(isAtHistoricalLow(0.99)).toBe(true);
    expect(isAtHistoricalLow(0.9)).toBe(false);
  });
});

describe('compareRankedDeals', () => {
  const deal = (id: string, history: number | null, discount = 80) => ({
    id,
    rank: rankScore(rating, discount, history),
  });

  it('sorts by score before considering history', () => {
    const betterScore = deal('better-score', 0.3, 90);
    const betterHistory = deal('better-history', 1);
    expect([betterHistory, betterScore].sort(compareRankedDeals)).toEqual([betterScore, betterHistory]);
  });

  it('breaks score ties by history, putting missing history last', () => {
    const missing = deal('missing', null);
    const close = deal('close', 0.8);
    const lowest = deal('lowest', 1);
    expect([missing, close, lowest].sort(compareRankedDeals)).toEqual([lowest, close, missing]);
  });

  it('keeps the order stable when score and history are identical', () => {
    const a = deal('a', null);
    const b = deal('b', null);
    expect([b, a].sort(compareRankedDeals)).toEqual([a, b]);
  });
});
