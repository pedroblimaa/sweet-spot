import { assembleDeal, type AssembleOptions } from './deal-assembler.js';
import type { Quality } from './deal.contract.js';
import type { GameCandidate } from './game-candidates.js';

const quality: Quality = { score: 90, metacritic: 90, players: { source: 'steam', percentPositive: 95, count: 10_000, label: 'Very Positive' } };

const game: GameCandidate = {
  id: 'steam:100',
  cheapsharkGameId: '42',
  title: 'Test Game',
  editionKey: 'test game',
  steamAppId: '100',
  releaseYear: 2020,
  thumb: 'thumb.jpg',
  qualityInput: { metacritic: 90, players: { source: 'steam', percentPositive: 95, count: 10_000, label: 'Very Positive' } },
  usdOffers: [
    offer('steam', 10, 40, 75),
    offer('gmg', 8, 40, 80),
  ],
};

const options: AssembleOptions = { minDiscount: 40, stores: new Set(['steam', 'gmg']), usdToBrl: 5, currentYear: 2026 };

describe('assembleDeal', () => {
  it('picks the cheapest selected store and compares it with the USD low', () => {
    const deal = assembleDeal(game, quality, { cheapsharkLowUsd: 8 }, options)!;
    expect(deal.best.storeKey).toBe('gmg');
    expect(deal.atHistoricalLow).toBe(true);
    expect(deal.otherOffers.map((o) => o.storeKey)).toEqual(['steam']);
    expect(deal.rank.score).toBe(78.4);
    expect(deal.rank.recency).toBe(0.435);
    expect(deal.rank.popularity).toBe(0.6);
  });

  it('swaps in the Brazilian Steam price and compares in reais', () => {
    const deal = assembleDeal(game, quality, { steamBr: { finalBrl: 30, initialBrl: 120, discountPercent: 75 } }, options)!;
    // R$ 30 beats GMG's US$ 8 × 5 = R$ 40.
    expect(deal.best.storeKey).toBe('steam');
    expect(deal.best.price).toEqual({ amount: 30, currency: 'BRL' });
  });

  it('orders the other stores by their cost in reais', () => {
    const deal = assembleDeal(
      { ...game, usdOffers: [offer('gmg', 9, 40, 78), offer('fanatical', 7, 40, 82), offer('steam', 10, 40, 75)] },
      quality,
      { steamBr: { finalBrl: 60, initialBrl: 120, discountPercent: 50 } },
      { ...options, stores: new Set(['steam', 'gmg', 'fanatical']) },
    )!;
    // US$ 7 = R$ 35, US$ 9 = R$ 45, then Steam at R$ 60.
    expect([deal.best, ...deal.otherOffers].map((o) => o.storeKey)).toEqual(['fanatical', 'gmg', 'steam']);
  });

  it('ignores stores the user turned off', () => {
    const deal = assembleDeal(game, quality, {}, { ...options, stores: new Set(['steam']) })!;
    expect(deal.best.storeKey).toBe('steam');
    expect(deal.otherOffers).toEqual([]);
  });

  it('drops the game when the best discount is below the cut', () => {
    expect(assembleDeal(game, quality, {}, { ...options, minDiscount: 85 })).toBeNull();
  });

  it('uses IsThereAnyDeal prices and its BRL low when present', () => {
    const deal = assembleDeal(
      game,
      quality,
      {
        itad: {
          historyLowBrl: 20,
          offers: [{ shopId: 50, price: 25, regular: 100, cutPercent: 75, url: 'https://nuuvem.example' }],
        },
      },
      { ...options, stores: new Set(['nuuvem']) },
    )!;
    expect(deal.best.storeName).toBe('Nuuvem');
    expect(deal.historicalLow).toEqual({ amount: 20, currency: 'BRL' });
    expect(deal.rank.historyRatio).toBe(0.8);
  });
});

function offer(storeKey: string, price: number, regular: number, cutPercent: number) {
  return {
    storeKey,
    storeName: storeKey,
    price: { amount: price, currency: 'USD' as const },
    regular: { amount: regular, currency: 'USD' as const },
    cutPercent,
    url: `https://example.com/${storeKey}`,
  };
}
