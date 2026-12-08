import { load } from 'cheerio';
import type { PlayerRating } from '../../deals/deal.contract.js';
import type { PriceKind, PsPrice, PsProduct } from '../../ps5/ps5.types.js';

interface Ref {
  __ref: string;
}
interface Media {
  type: string;
  role: string;
  url: string;
}
interface Entity {
  __typename?: string;
  id?: string;
  name?: string;
  invariantName?: string;
  platforms?: string[];
  topCategory?: string;
  type?: string;
  storeDisplayClassification?: string;
  edition?: { name?: string };
  releaseDate?: string | { value?: string };
  localizedGenres?: { value: string }[];
  media?: Media[];
  concept?: Ref;
  defaultProduct?: Ref;
  webctas?: (Ref | Entity)[];
  starRating?: {
    totalRatingsCount: number;
    ratingsDistribution: { rating: number; percentageRaw: number }[];
  };
  local?: { telemetryMeta?: { skuDetail?: { skuPriceDetail?: RawPrice[] } } };
  price?: { endTime?: string | null; displayUpsellText?: string | null };
}
export interface RawPrice {
  originalPriceValue: number;
  discountPriceValue: number;
  priceCurrencyCode: string;
  offerBranding: string;
  offerIsTiedToSubscription: boolean;
  offerApplicability: string;
  offerQualification?: { type: string; value: string }[];
  discountPriceFormatted?: string;
  endsAt?: string | null;
}

const FULL_GAMES = new Set(['FULL_GAME', 'PREMIUM_EDITION', 'GAME_BUNDLE']);

/** Merge partial Apollo entities from each server-rendered microfrontend. */
export function storeEntities(html: string): {
  cache: Record<string, Entity>;
  conceptId: string;
  statusCode: number | undefined;
} {
  const $ = load(html);
  const raw = $('#__NEXT_DATA__').text();
  if (!raw) throw new Error('PS Store page has no embedded data');
  const data = JSON.parse(raw) as {
    props: {
      apolloState?: Record<string, Entity>;
      pageProps: {
        statusCode?: number;
        conceptId?: string;
        batarangs?: Record<string, { text?: string }>;
      };
    };
  };
  const cache: Record<string, Entity> = { ...data.props.apolloState };
  for (const block of Object.values(data.props.pageProps.batarangs ?? {})) {
    const fragment = load(block.text ?? '');
    fragment('script[type="application/json"]').each((_, script) => {
      const part = JSON.parse(fragment(script).text()) as {
        cache?: Record<string, Entity>;
      };
      for (const [key, value] of Object.entries(part.cache ?? {})) {
        const previous = cache[key];
        cache[key] = { ...previous, ...value };
        if (
          previous?.webctas?.some((cta) => '__ref' in cta) &&
          !value.webctas?.some((cta) => '__ref' in cta)
        ) {
          cache[key].webctas = previous.webctas;
        }
      }
    });
  }
  return {
    cache,
    conceptId: data.props.pageProps.conceptId ?? '',
    statusCode: data.props.pageProps.statusCode,
  };
}

/** The concept page answered 404: Sony removed it from the store. */
export class ConceptGoneError extends Error {
  constructor(conceptId: string) {
    super(`PS Store concept ${conceptId} no longer exists`);
  }
}

/** Store ids end up in store links; anything else is treated as malformed data. */
const PRODUCT_ID = /^[A-Z0-9_-]+$/;
/** Covers are only taken from Sony's image CDN. */
const COVER_HOST = 'image.api.playstation.com';
/** Trial, subscription-included and experiment offers are not purchases. */
const NOT_A_PURCHASE = /trial|experiment|inclu[ií]do|avalia[cç][aã]o/i;

export function parsePsProducts(
  html: string,
  expectedConceptId: string,
): PsProduct[] {
  const { cache, conceptId, statusCode } = storeEntities(html);
  if (statusCode === 404) throw new ConceptGoneError(expectedConceptId);
  if (statusCode && statusCode !== 200)
    throw new Error('PS Store product is unavailable');
  if (conceptId && conceptId !== expectedConceptId)
    throw new Error('PS Store concept mismatch');
  const main = requireDefaultProduct(cache, expectedConceptId);
  const fallbackRating = parsePlayerRating(main.starRating);
  return Object.values(cache)
    .filter((entity) => isPs5Game(entity, expectedConceptId, main.id!))
    .map((product) =>
      toProduct(
        { ...product, releaseDate: product.releaseDate ?? main.releaseDate },
        cache,
        expectedConceptId,
        fallbackRating,
      ),
    );
}

/** A full PS5 game of this concept; cross-sold products of other concepts are left out. */
function isPs5Game(
  entity: Entity,
  conceptId: string,
  defaultProductId: string,
): boolean {
  const ownConcept =
    entity.id === defaultProductId ||
    entity.concept?.__ref === `Concept:${conceptId}`;
  return (
    entity.__typename === 'Product' &&
    ownConcept &&
    PRODUCT_ID.test(entity.id ?? '') &&
    !!entity.platforms?.includes('PS5') &&
    entity.topCategory === 'GAME' &&
    FULL_GAMES.has(entity.storeDisplayClassification ?? '')
  );
}

function requireDefaultProduct(
  cache: Record<string, Entity>,
  conceptId: string,
): Entity {
  const reference = cache[`Concept:${conceptId}`]?.defaultProduct;
  const product = reference ? cache[reference.__ref] : undefined;
  if (
    !product ||
    product.__typename !== 'Product' ||
    !product.id ||
    !Array.isArray(product.platforms) ||
    !product.topCategory ||
    !product.storeDisplayClassification
  ) {
    throw new Error('PS Store returned incomplete product data');
  }
  return product;
}

function toProduct(
  product: Entity,
  cache: Record<string, Entity>,
  conceptId: string,
  rating: PlayerRating | null,
): PsProduct {
  return {
    id: product.id!,
    conceptId,
    title: product.name ?? product.invariantName ?? '',
    invariantTitle: product.invariantName ?? product.name ?? '',
    edition: product.edition?.name ?? '',
    coverUrl: coverUrl(product.media),
    releaseYear: releaseYear(product.releaseDate),
    genres: (product.localizedGenres ?? []).map((g) => g.value).slice(0, 3),
    players: parsePlayerRating(product.starRating) ?? rating,
    prices: cheapestByKind(purchaseOffers(product, cache).flatMap(toPrice)),
  };
}

/** Price entries of the product's buy and PS Plus discount buttons, with each button's end date. */
function purchaseOffers(
  product: Entity,
  cache: Record<string, Entity>,
): RawPrice[] {
  return (product.webctas ?? [])
    .map((entry) => ('__ref' in entry ? cache[entry.__ref] : entry))
    .filter(
      (cta): cta is Entity =>
        cta?.type === 'ADD_TO_CART' || cta?.type === 'UPSELL_PS_PLUS_DISCOUNT',
    )
    .filter((cta) => !NOT_A_PURCHASE.test(cta.price?.displayUpsellText ?? ''))
    .flatMap((cta) =>
      (cta.local?.telemetryMeta?.skuDetail?.skuPriceDetail ?? []).map(
        (price) => ({ ...price, endsAt: cta.price?.endTime }),
      ),
    );
}

function coverUrl(media: Media[] | undefined): string {
  const url = media?.find(
    (m) => m.type === 'IMAGE' && m.role === 'MASTER',
  )?.url;
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === COVER_HOST
      ? parsed.href
      : '';
  } catch {
    return '';
  }
}

function releaseYear(value: Entity['releaseDate']): number | null {
  const date = typeof value === 'string' ? value : value?.value;
  const year = date ? Number(date.slice(0, 4)) : null;
  return year && Number.isInteger(year) ? year : null;
}

/**
 * Which kind of purchase a price entry is, or null when it is not one we rank:
 * upsells that are not PS Plus, offers tied to another subscription, trials,
 * other brandings, free PS Plus claims and gated regular offers.
 */
export function classifyOffer(raw: RawPrice): PriceKind | null {
  if (NOT_A_PURCHASE.test(raw.discountPriceFormatted ?? '')) return null;
  if (raw.offerBranding === 'PS_PLUS')
    return raw.discountPriceValue === 0 ? null : 'ps-plus';
  if (raw.offerBranding !== 'NONE') return null;
  if (raw.offerApplicability === 'UPSELL' || raw.offerIsTiedToSubscription)
    return null;
  if (raw.offerQualification?.length) return null;
  return 'regular';
}

function toPrice(raw: RawPrice): PsPrice[] {
  if (raw.priceCurrencyCode !== 'BRL')
    throw new Error('PS Store returned a non-BRL price');
  const kind = classifyOffer(raw);
  const money = parseMoney(raw);
  if (!kind || !money) return [];
  return [{ kind, ...money, endsAt: parseEndsAt(raw.endsAt) }];
}

function parseMoney(
  raw: RawPrice,
): Pick<PsPrice, 'cents' | 'regularCents' | 'discount'> | null {
  const { discountPriceValue: cents, originalPriceValue: regularCents } = raw;
  if (
    !Number.isSafeInteger(cents) ||
    !Number.isSafeInteger(regularCents) ||
    cents < 0 ||
    regularCents < cents
  )
    return null;
  const discount = regularCents
    ? Math.round(100 * (1 - cents / regularCents))
    : 0;
  return { cents, regularCents, discount };
}

/** Epoch milliseconds or an ISO date; anything unparseable means "no end date". */
export function parseEndsAt(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function cheapestByKind(prices: PsPrice[]): PsPrice[] {
  return (['regular', 'ps-plus'] as const).flatMap((kind) => {
    const price = prices
      .filter((p) => p.kind === kind)
      .sort((a, b) => a.cents - b.cents)[0];
    return price ? [price] : [];
  });
}

export function parsePlayerRating(
  rating: Entity['starRating'],
): PlayerRating | null {
  if (
    !rating ||
    !Number.isInteger(rating.totalRatingsCount) ||
    rating.totalRatingsCount <= 0
  )
    return null;
  if (
    !Array.isArray(rating.ratingsDistribution) ||
    rating.ratingsDistribution.length !== 5
  )
    return null;
  if (new Set(rating.ratingsDistribution.map((r) => r.rating)).size !== 5)
    return null;
  if (
    rating.ratingsDistribution.some(
      (r) =>
        !Number.isFinite(r.percentageRaw) ||
        r.percentageRaw < 0 ||
        r.percentageRaw > 100,
    )
  )
    return null;
  const positive = rating.ratingsDistribution
    .filter((r) => r.rating >= 4)
    .reduce((sum, r) => sum + r.percentageRaw, 0);
  return {
    source: 'playstation',
    percentPositive: Math.min(100, positive),
    count: rating.totalRatingsCount,
    label: null,
  };
}
