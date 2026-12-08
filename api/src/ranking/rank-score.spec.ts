import type { PlayerRating, Quality } from '../deals/deal.contract.js';
import { rateQuality } from './quality.js';
import { compareRankedDeals, isAtHistoricalLow, rankScore } from './rank-score.js';

const steam = (percentPositive: number, count: number): PlayerRating => ({
  source: 'steam',
  percentPositive,
  count,
  label: null,
});

const rating: Quality = { score: 90, metacritic: 90, players: steam(95, 10_000) };

const score = (
  rating: Quality,
  cutPercent: number,
  historyRatio: number | null,
  releaseYear: number | null = 2026,
  currentYear = 2026,
) => rankScore({ rating, cutPercent, historyRatio, releaseYear, currentYear });

describe('rankScore', () => {
  it('gives no Metacritic points when its score is missing instead of transferring them to Steam', () => {
    const missing = rateQuality({ ...rating, metacritic: null })!;
    const zero = rateQuality({ ...rating, metacritic: 0 })!;
    expect(score(missing, 80, null).score).toBe(score(zero, 80, null).score);
  });

  it('lets a 2025 game at 80% off beat a comparable 2010 game at 90% off in 2026', () => {
    expect(score(rating, 80, null, 2025).score).toBeGreaterThan(score(rating, 90, null, 2010).score);
  });

  it('removes the entire recency bonus when the release year is unknown', () => {
    const unknown = score(rating, 80, null, null);
    expect(unknown).toMatchObject({ score: 74, recency: null });
    expect(score(rating, 80, null, 2026).score - unknown.score).toBe(10);
    expect(unknown.score).toBeLessThan(score(rating, 80, null, 2010).score);
  });

  it('keeps the ranking score in range at the maximum of all five factors', () => {
    expect(score({ ...rating, score: 100, players: steam(95, 1_000_000) }, 100, null).score).toBe(100);
  });

  it('combines 50% quality, 15% popularity, 25% discount and 10% recency', () => {
    const rank = score(rating, 80, 1);
    expect(rank.score).toBe(84);
    expect(rank).toMatchObject({ quality: 0.9, popularity: 0.6, deal: 0.8, recency: 1 });
  });

  it('gives Metacritic and Steam 25% each when both are available', () => {
    const low = rateQuality({ ...rating, metacritic: 60 })!;
    const high = rateQuality({ ...rating, metacritic: 80 })!;
    expect(score(high, 80, null).score - score(low, 80, null).score).toBeCloseTo(5);
  });

  it('keeps only the Steam share when Metacritic is missing', () => {
    const steamOnly = rateQuality({
      ...rating,
      metacritic: null,
      players: steam(86, 50_000),
    })!;
    expect(score(steamOnly, 80, null).score).toBe(62.5);
  });

  it('keeps only the Metacritic share when Steam is missing and gives zero popularity without reviews', () => {
    const metacriticOnly = rateQuality({
      ...rating,
      players: null,
    })!;
    expect(score(metacriticOnly, 80, null).score).toBe(52.5);
  });

  it('lets popularity lift equally rated games at the same discount', () => {
    const niche = score({ ...rating, players: steam(95, 1_000) }, 80, 1);
    const popular = score({ ...rating, players: steam(95, 100_000) }, 80, 1);
    expect(popular.score - niche.score).toBe(6);
  });

  it('caps the popularity advantage so an excellent niche game can still win', () => {
    const niche = score({ ...rating, score: 98, players: steam(95, 1_000) }, 90, null);
    const popular = score({ ...rating, score: 80, players: steam(95, 10_000_000) }, 40, null);
    expect(niche.score).toBeGreaterThan(popular.score);
  });

  it('increases the score by five points for twenty more discount points', () => {
    expect(score(rating, 80, null).score - score(rating, 60, null).score).toBe(5);
  });

  it('keeps the score unchanged when price history changes or is missing', () => {
    expect([null, 0.3, 1].map((history) => score(rating, 80, history).score)).toEqual([84, 84, 84]);
  });

  it('bounds discounts and a stale history above the current price', () => {
    expect(score(rating, 120, 1.4)).toMatchObject({
      deal: 1,
      historyRatio: 1,
    });
    expect(score(rating, -20, null).deal).toBe(0);
    expect(isAtHistoricalLow(0.99)).toBe(true);
    expect(isAtHistoricalLow(0.9)).toBe(false);
  });
});

describe('compareRankedDeals', () => {
  const deal = (id: string, history: number | null, discount = 80) => ({
    id,
    rank: score(rating, discount, history),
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
