import { parseImportedMinimum } from './psprices.client.js';
import { PS_ID } from '../../../test/support/ps5-fixtures.js';

const url =
  'https://psprices.com/region-br/game/4715953/ghost-of-tsushima-versao-do-diretor';
const html = `<main><a href="https://store.playstation.com/pt-br/product/${PS_ID}">Buy</a>
  <div id="game-about">Lowest price R$ 146,95 Nov. 18, 2022</div></main>`;
describe('historical minimum import', () => {
  it('matches the SKU in structured data when the purchase link redirects', () => {
    const redirected = `<script type="application/ld+json">${JSON.stringify({ sku: PS_ID, offers: { priceCurrency: 'BRL' } })}</script>
      <div data-test-id="spec-row-lowest-price">Lowest price R$ 146,95 Nov. 18, 2022</div>`;
    expect(parseImportedMinimum(redirected, PS_ID, url)?.cents).toBe(14695);
    expect(
      parseImportedMinimum(redirected.replace('BRL', 'USD'), PS_ID, url),
    ).toBeNull();
  });
  it('imports only the matching Brazilian SKU with its date', () => {
    expect(parseImportedMinimum(html, PS_ID, url)).toEqual({
      cents: 14695,
      lowestAt: '2022-11-18T12:00:00.000Z',
      sourceUrl: url,
    });
  });
  it('rejects wrong products and incomplete records', () => {
    expect(parseImportedMinimum(html, 'another-sku', url)).toBeNull();
    expect(
      parseImportedMinimum(html.replace('Nov. 18, 2022', ''), PS_ID, url),
    ).toBeNull();
  });
});
