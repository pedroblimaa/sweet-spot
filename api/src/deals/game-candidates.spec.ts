import { groupCandidates } from './game-candidates.js';
import type { CheapsharkDeal } from '../sources/cheapshark/cheapshark.client.js';

describe('groupCandidates', () => {
  const row = (over: Partial<CheapsharkDeal>): CheapsharkDeal => ({
    title: 'Game',
    dealID: 'd',
    storeID: '1',
    gameID: '1',
    salePrice: '5',
    normalPrice: '20',
    savings: '75',
    metacriticScore: '88',
    steamRatingText: 'Very Positive',
    steamRatingPercent: '92',
    steamRatingCount: '5000',
    steamAppID: '10',
    releaseDate: 0,
    thumb: '',
    ...over,
  });

  it('drops expansions listed without Steam data', () => {
    const games = groupCandidates(
      [
        row({ gameID: '1', title: 'XCOM 2' }),
        row({ gameID: '2', title: 'XCOM 2: War of the Chosen', steamAppID: null, steamRatingPercent: '0', steamRatingCount: '0' }),
      ],
      (id) => id,
    );
    expect(games.map((g) => g.title)).toEqual(['XCOM 2']);
  });

  it('merges store rows of one game and skips unknown stores', () => {
    const games = groupCandidates([row({ storeID: '1' }), row({ storeID: '3' }), row({ storeID: '999' })], (id) => id);
    expect(games).toHaveLength(1);
    expect(games[0].usdOffers.map((o) => o.storeKey)).toEqual(['steam', 'gmg']);
  });
});
