import type { StoredProduct } from '../../src/ps5/ps5.types.js';

export const PS_ID = 'UP9000-PPSA02225_00-GHOSTDIRECTORPS5';
export function psProduct(patch: Partial<StoredProduct> = {}): StoredProduct {
  return {
    id: PS_ID,
    conceptId: '235227',
    title: 'Ghost of Tsushima VERSÃO DO DIRETOR',
    invariantTitle: "Ghost of Tsushima: Director's Cut",
    edition: 'Standard',
    coverUrl: 'https://image.api.playstation.com/cover.jpg',
    releaseYear: 2021,
    genres: ['Ação'],
    players: {
      source: 'playstation',
      percentPositive: 97,
      count: 10000,
      label: null,
    },
    metacritic: 87,
    metacriticUrl: null,
    metadataAt: null,
    checkedAt: new Date().toISOString(),
    prices: [
      {
        kind: 'regular',
        cents: 14695,
        regularCents: 34990,
        discount: 58,
        endsAt: null,
      },
      {
        kind: 'ps-plus',
        cents: 9990,
        regularCents: 34990,
        discount: 71,
        endsAt: null,
      },
    ],
    ...patch,
  };
}

export function storeHtml(
  options: {
    plus?: boolean;
    platform?: string;
    currency?: string;
    included?: boolean;
    partial?: boolean;
    statusCode?: number;
    coverUrl?: string;
    /** Other products in the page cache, as patches of the main one. */
    extraProducts?: Record<string, unknown>[];
  } = {},
): string {
  const id = PS_ID,
    sku = `${id}-U001`,
    cta = `GameCTA:purchase:${id}`,
    plus = `GameCTA:plus:${id}`;
  const price = (subscription: boolean) => ({
    type: subscription ? 'UPSELL_PS_PLUS_DISCOUNT' : 'ADD_TO_CART',
    price: { endTime: '1893456000000' },
    local: {
      telemetryMeta: {
        skuDetail: {
          skuId: sku,
          skuPriceDetail: [
            {
              priceCurrencyCode: options.currency ?? 'BRL',
              originalPriceValue: 34990,
              discountPriceValue: subscription ? 9990 : 14695,
              offerBranding: subscription ? 'PS_PLUS' : 'NONE',
              offerApplicability:
                options.included || subscription ? 'UPSELL' : 'APPLICABLE',
              offerIsTiedToSubscription: subscription,
              offerQualification: [],
            },
          ],
        },
      },
    },
  });
  const product = {
    __typename: 'Product',
    id,
    name: 'Ghost of Tsushima',
    invariantName: "Ghost of Tsushima: Director's Cut",
    platforms: [options.platform ?? 'PS5'],
    topCategory: 'GAME',
    storeDisplayClassification: 'FULL_GAME',
    concept: { __ref: 'Concept:235227' },
    releaseDate: '2021-08-20T00:00:00Z',
    media: [
      {
        type: 'IMAGE',
        role: 'MASTER',
        url: options.coverUrl ?? 'https://image.api.playstation.com/cover.jpg',
      },
    ],
    localizedGenres: [{ value: 'Ação' }],
    starRating: {
      totalRatingsCount: 10000,
      ratingsDistribution: [
        { rating: 5, percentageRaw: 94 },
        { rating: 4, percentageRaw: 3 },
        { rating: 3, percentageRaw: 1 },
        { rating: 2, percentageRaw: 1 },
        { rating: 1, percentageRaw: 1 },
      ],
    },
    webctas: [{ __ref: cta }, ...(options.plus ? [{ __ref: plus }] : [])],
  };
  const cache: Record<string, unknown> = {
    [`Product:${id}`]: product,
    'Concept:235227': { defaultProduct: { __ref: `Product:${id}` } },
    [cta]: price(false),
    [plus]: price(true),
  };
  for (const extra of options.extraProducts ?? [])
    cache[`Product:${String(extra.id)}`] = { ...product, ...extra };
  const embedded = `<script type="application/json">${JSON.stringify({ cache })}</script>`;
  const partial = options.partial
    ? {
        partial: {
          text: `<script type="application/json">${JSON.stringify({ cache: { [`Product:${id}`]: { webctas: [{ type: 'ADD_TO_CART' }] } } })}</script>`,
        },
      }
    : {};
  const next = JSON.stringify({
    props: {
      apolloState: {},
      pageProps: {
        conceptId: '235227',
        statusCode: options.statusCode ?? 200,
        batarangs: { cta: { text: embedded }, ...partial },
      },
    },
  }).replace(/</g, '\\u003c');
  return `<script id="__NEXT_DATA__" type="application/json">${next}</script>`;
}

export function criticHtml(): string {
  // Flattened Nuxt references: the PC score deliberately differs from PS5.
  const values = [
    { title: 1, platforms: 2, criticScoreSummary: 3 },
    "Ghost of Tsushima: Director's Cut",
    [4, 5],
    {},
    { name: 6, criticScoreSummary: 8 },
    { name: 7, criticScoreSummary: 9 },
    'PC',
    'PlayStation 5',
    { score: 10 },
    { score: 11 },
    99,
    87,
  ];
  return `<script id="__NUXT_DATA__" type="application/json">${JSON.stringify(values)}</script>`;
}
