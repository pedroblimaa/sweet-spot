import type { HistoricalMinimum } from '../ps5.types.js';
import { mergeMinima } from './ps5-history.js';

const observed: HistoricalMinimum = {
  productId: 'P1',
  kind: 'regular',
  cents: 10000,
  lowestAt: '2026-12-01',
  since: '2026-11-01',
  source: 'observed',
  sourceUrl: null,
  observations: 4,
};
const imported: HistoricalMinimum = {
  ...observed,
  cents: 9000,
  lowestAt: '2022-01-01',
  since: '2022-01-01',
  source: 'psprices',
  sourceUrl: 'https://psprices.com/region-br/game/1/x',
  observations: 0,
};

describe('mergeMinima', () => {
  it('prefers a lower imported minimum and keeps our observation count', () => {
    expect(mergeMinima([observed], [imported])).toEqual([
      { ...imported, observations: 4 },
    ]);
  });

  it('keeps our own minimum when we saw a lower price', () => {
    expect(mergeMinima([observed], [{ ...imported, cents: 12000 }])).toEqual([
      observed,
    ]);
  });

  it('lets the import win a tie, since it has the longer history', () => {
    expect(
      mergeMinima([observed], [{ ...imported, cents: 10000 }])[0].source,
    ).toBe('psprices');
  });

  it('never mixes price kinds or products', () => {
    const plus = { ...imported, kind: 'ps-plus' as const };
    const other = { ...imported, productId: 'P2' };
    expect(mergeMinima([observed], [plus, other])).toHaveLength(3);
  });
});
