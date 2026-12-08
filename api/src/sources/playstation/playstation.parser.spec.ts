import {
  ConceptGoneError,
  classifyOffer,
  parseEndsAt,
  parsePlayerRating,
  parsePsProducts,
  type RawPrice,
} from './playstation.parser.js';
import { PS_ID, storeHtml } from '../../../test/support/ps5-fixtures.js';

describe('PS Store public page parser', () => {
  it('extracts BRL cents, expiration, PS5 metadata and positive player ratings', () => {
    const [product] = parsePsProducts(storeHtml(), '235227');
    expect(product.prices[0]).toEqual({
      kind: 'regular',
      cents: 14695,
      regularCents: 34990,
      discount: 58,
      endsAt: '2030-01-01T00:00:00.000Z',
    });
    expect(product.players).toMatchObject({
      source: 'playstation',
      percentPositive: 97,
      count: 10000,
    });
    expect(product.releaseYear).toBe(2021);
  });
  it('keeps subscription discounts separate from normal purchase', () => {
    expect(
      parsePsProducts(storeHtml({ plus: true }), '235227')[0].prices.map(
        (p) => p.kind,
      ),
    ).toEqual(['regular', 'ps-plus']);
  });
  it('preserves CTA references across partial microfrontend payloads', () => {
    expect(
      parsePsProducts(storeHtml({ partial: true }), '235227')[0].prices,
    ).toHaveLength(1);
  });
  it('ignores subscription catalog upsells and PS4-only games', () => {
    expect(
      parsePsProducts(storeHtml({ included: true }), '235227')[0].prices,
    ).toEqual([]);
    expect(parsePsProducts(storeHtml({ platform: 'PS4' }), '235227')).toEqual(
      [],
    );
  });
  it('rejects a different currency or concept and detects markup changes', () => {
    expect(() =>
      parsePsProducts(storeHtml({ currency: 'USD' }), '235227'),
    ).toThrow('non-BRL');
    expect(() => parsePsProducts(storeHtml(), '123')).toThrow('mismatch');
    expect(() => parsePsProducts('<html></html>', '235227')).toThrow(
      'embedded data',
    );
  });
  it('does not invent a rating without the star distribution', () => {
    expect(
      parsePlayerRating({ totalRatingsCount: 100, ratingsDistribution: [] }),
    ).toBeNull();
  });

  it.each([undefined, {}])(
    'rejects missing product microfrontends (%j)',
    (batarangs) => {
      const html = embeddedStorePage({
        conceptId: '235227',
        statusCode: 200,
        batarangs,
      });
      expect(() => parsePsProducts(html, '235227')).toThrow(
        'incomplete product data',
      );
    },
  );

  it('rejects a concept whose default product was not delivered', () => {
    const html = embeddedStorePage(
      { conceptId: '235227', statusCode: 200 },
      { 'Concept:235227': { defaultProduct: { __ref: 'Product:missing' } } },
    );
    expect(() => parsePsProducts(html, '235227')).toThrow(
      'incomplete product data',
    );
  });

  it('rejects partial product metadata instead of interpreting it as PS4-only', () => {
    const html = storeHtml().replace('platforms', 'missingPlatforms');
    expect(() => parsePsProducts(html, '235227')).toThrow(
      'incomplete product data',
    );
  });

  it('keeps a complete product without purchase CTAs as unavailable to buy', () => {
    const html = storeHtml().replace('webctas', 'unavailableCtas');
    const [product] = parsePsProducts(html, '235227');
    expect(product.id).toBeDefined();
    expect(product.prices).toEqual([]);
  });
});

function embeddedStorePage(
  pageProps: Record<string, unknown>,
  apolloState = {},
): string {
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { apolloState, pageProps },
  })}</script>`;
}

describe('PS Store page edge cases', () => {
  it('reports a removed concept separately from a transient failure', () => {
    const gone = storeHtml({ statusCode: 404 });
    const broken = storeHtml({ statusCode: 500 });
    expect(() => parsePsProducts(gone, '235227')).toThrow(ConceptGoneError);
    expect(() => parsePsProducts(broken, '235227')).toThrow('unavailable');
  });

  it('leaves out cross-sold products of another concept', () => {
    const html = storeHtml({
      extraProducts: [{ id: 'OTHER-GAME', concept: { __ref: 'Concept:999' } }],
    });
    expect(parsePsProducts(html, '235227').map((p) => p.id)).toEqual([PS_ID]);
  });

  it('skips products whose id could alter the store link', () => {
    const html = storeHtml({ extraProducts: [{ id: '../evil' }] });
    expect(parsePsProducts(html, '235227').map((p) => p.id)).toEqual([PS_ID]);
  });

  it('accepts covers only from the PlayStation image CDN', () => {
    const html = storeHtml({ coverUrl: 'https://tracker.example/x.jpg' });
    expect(parsePsProducts(storeHtml(), '235227')[0].coverUrl).toBe(
      'https://image.api.playstation.com/cover.jpg',
    );
    expect(parsePsProducts(html, '235227')[0].coverUrl).toBe('');
  });
});

describe('offer parsing', () => {
  const regular: RawPrice = {
    originalPriceValue: 34990,
    discountPriceValue: 14695,
    priceCurrencyCode: 'BRL',
    offerBranding: 'NONE',
    offerIsTiedToSubscription: false,
    offerApplicability: 'APPLICABLE',
  };

  it('classifies purchases and leaves out offers that are not ones', () => {
    expect(classifyOffer(regular)).toBe('regular');
    expect(
      classifyOffer({
        ...regular,
        offerBranding: 'PS_PLUS',
        offerApplicability: 'UPSELL',
      }),
    ).toBe('ps-plus');
    expect(
      classifyOffer({
        ...regular,
        offerBranding: 'PS_PLUS',
        discountPriceValue: 0,
      }),
    ).toBeNull();
    expect(
      classifyOffer({ ...regular, offerApplicability: 'UPSELL' }),
    ).toBeNull();
    expect(
      classifyOffer({ ...regular, offerIsTiedToSubscription: true }),
    ).toBeNull();
    expect(classifyOffer({ ...regular, offerBranding: 'EA_PLAY' })).toBeNull();
    expect(
      classifyOffer({
        ...regular,
        offerQualification: [{ type: 'x', value: 'y' }],
      }),
    ).toBeNull();
    expect(
      classifyOffer({ ...regular, discountPriceFormatted: 'Incluído' }),
    ).toBeNull();
  });

  it('reads epoch and ISO end dates and ignores unreadable ones', () => {
    expect(parseEndsAt('1893456000000')).toBe('2030-01-01T00:00:00.000Z');
    expect(parseEndsAt('2030-01-01T00:00:00Z')).toBe(
      '2030-01-01T00:00:00.000Z',
    );
    expect(parseEndsAt('soon')).toBeNull();
    expect(parseEndsAt(null)).toBeNull();
  });
});
