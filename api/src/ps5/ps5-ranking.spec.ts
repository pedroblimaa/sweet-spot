import { rankPs5 } from './ps5-ranking.js';
import { psProduct, PS_ID } from '../../test/support/ps5-fixtures.js';
import type { HistoricalMinimum } from './ps5.types.js';

const options = {
  minScore: 80,
  minDiscount: 40,
  includePsPlus: false,
  limit: 100,
  currentYear: 2026,
  now: '2026-12-07T12:00:00Z',
};
const minimum: HistoricalMinimum = {
  productId: PS_ID,
  kind: 'regular',
  cents: 14695,
  lowestAt: '2022-11-18',
  since: '2022-11-18',
  source: 'psprices',
  sourceUrl: 'https://psprices.com/example',
  observations: 0,
};
describe('PS5 ranking policy', () => {
  it('uses a stable game id when a different edition becomes cheapest', () => {
    const product = psProduct();
    const edition = psProduct({
      id: 'OTHER-EDITION',
      prices: [
        {
          kind: 'regular',
          cents: 5000,
          regularCents: 20000,
          discount: 75,
          endsAt: null,
        },
      ],
    });
    expect(rankPs5([product], [], options)[0].id).toBe(
      rankPs5([edition], [], options)[0].id,
    );
  });
  it('rates players with PS Store reviews', () => {
    const [deal] = rankPs5([psProduct()], [minimum], options);
    expect(deal.quality.players?.source).toBe('playstation');
    expect(deal.rank.popularity).toBe(0.6);
    expect(deal.atHistoricalLow).toBe(true);
  });
  it('selects PS Plus only when enabled and does not mix its history', () => {
    const [deal] = rankPs5([psProduct()], [minimum], {
      ...options,
      includePsPlus: true,
    });
    expect(deal.best.price.amount).toBe(99.9);
    expect(deal.best.subscription).toBe('ps-plus');
    expect(deal.historicalLow).toBeNull();
  });
  it('does not award the historical low badge on the first own observation', () => {
    const [deal] = rankPs5(
      [psProduct()],
      [
        {
          ...minimum,
          source: 'observed',
          observations: 1,
          since: psProduct().checkedAt,
        },
      ],
      options,
    );
    expect(deal.atHistoricalLow).toBe(false);
  });
  it('waits for a month of unchanged observations before awarding the badge', () => {
    const observedSince = (days: number) => ({
      ...minimum,
      source: 'observed' as const,
      observations: 1,
      since: new Date(
        Date.parse(psProduct().checkedAt) - days * 86_400_000,
      ).toISOString(),
    });
    expect(
      rankPs5([psProduct()], [observedSince(1)], options)[0].atHistoricalLow,
    ).toBe(false);
    expect(
      rankPs5([psProduct()], [observedSince(30)], options)[0].atHistoricalLow,
    ).toBe(true);
  });
  it('awards the badge once the observed price changed at least once', () => {
    const [deal] = rankPs5(
      [psProduct()],
      [
        {
          ...minimum,
          source: 'observed',
          observations: 2,
          since: psProduct().checkedAt,
        },
      ],
      options,
    );
    expect(deal.atHistoricalLow).toBe(true);
  });
  it('drops games without enough ratings', () => {
    expect(
      rankPs5([psProduct({ metacritic: null, players: null })], [], options),
    ).toEqual([]);
  });
  it('ignores expired prices', () => {
    const expired = psProduct({
      prices: psProduct().prices.map((p) => ({ ...p, endsAt: '2020-01-01' })),
    });
    expect(rankPs5([expired], [], options)).toEqual([]);
  });
  it('keeps one edition per concept', () => {
    expect(
      rankPs5([psProduct(), psProduct({ id: 'EDITION-TWO' })], [], options),
    ).toHaveLength(1);
  });
});
