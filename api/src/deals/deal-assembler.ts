import type {
  KeyshopOffer,
  Money,
  Offer,
  Quality,
  RankedDeal,
} from './deal.contract.js';
import type { GameCandidate } from './game-candidates.js';
import type { ItadGamePrices } from '../sources/itad/itad.client.js';
import type { SteamBrPrice } from '../sources/steam/steam-store.client.js';
import { STEAM, storeByItadId } from '../stores/store-catalog.js';
import { isAtHistoricalLow, rankScore } from '../ranking/rank-score.js';

export interface Enrichment {
  cheapsharkLowUsd?: number;
  steamBr?: SteamBrPrice;
  itad?: ItadGamePrices;
  keyshop?: KeyshopOffer;
}

export interface AssembleOptions {
  minDiscount: number;
  stores: ReadonlySet<string>;
  usdToBrl: number | null;
  currentYear: number;
}

interface PricedOffers {
  offers: Offer[];
  historicalLow: Money | null;
  /** Lowest current price in the same currency and market as historicalLow. */
  comparablePrice: number | null;
}

/**
 * Turns a candidate plus whatever the optional sources returned into a ranked
 * deal, or null when no selected store sells it at the minimum discount.
 */
export function assembleDeal(
  game: GameCandidate,
  quality: Quality,
  enrichment: Enrichment,
  options: AssembleOptions,
): RankedDeal | null {
  const priced = enrichment.itad?.offers.length
    ? fromItad(enrichment.itad, options.stores)
    : fromCheapshark(game, enrichment, options.stores);

  const byCost = [...priced.offers].sort(compareCost(options.usdToBrl));
  const [best, ...otherOffers] = byCost;
  if (!best || best.cutPercent < options.minDiscount) return null;

  const historyRatio =
    priced.historicalLow && priced.comparablePrice
      ? priced.historicalLow.amount / priced.comparablePrice
      : null;
  const rank = rankScore({
    rating: quality,
    cutPercent: best.cutPercent,
    historyRatio,
    releaseYear: game.releaseYear,
    currentYear: options.currentYear,
  });
  const coverUrl = game.steamAppId ? steamHeader(game.steamAppId) : game.thumb;

  return {
    platform: 'pc',
    id: game.id,
    title: game.title,
    coverUrl,
    coverFallbackUrl: game.thumb && game.thumb !== coverUrl ? game.thumb : null,
    steamAppId: game.steamAppId,
    releaseYear: game.releaseYear,
    genres: [],
    quality,
    best,
    otherOffers,
    historicalLow: priced.historicalLow,
    atHistoricalLow: isAtHistoricalLow(rank.historyRatio),
    keyshop: enrichment.keyshop ?? null,
    rank,
  };
}

/** IsThereAnyDeal: every price and the all-time low already in BRL, Nuuvem included. */
function fromItad(
  itad: ItadGamePrices,
  stores: ReadonlySet<string>,
): PricedOffers {
  const offers = itad.offers.flatMap((deal): Offer[] => {
    const store = storeByItadId(deal.shopId);
    if (!store || !stores.has(store.key)) return [];
    return [
      {
        storeKey: store.key,
        storeName: store.name,
        price: brl(deal.price),
        regular: brl(deal.regular),
        cutPercent: deal.cutPercent,
        url: deal.url,
      },
    ];
  });
  return {
    offers,
    historicalLow: itad.historyLowBrl === null ? null : brl(itad.historyLowBrl),
    comparablePrice: minPrice(offers),
  };
}

/**
 * CheapShark: US prices and US all-time low. The Steam offer is swapped for the
 * real Brazilian Steam price when the store endpoint returned one; the history
 * ratio still compares USD with USD so the currencies never mix.
 */
function fromCheapshark(
  game: GameCandidate,
  enrichment: Enrichment,
  stores: ReadonlySet<string>,
): PricedOffers {
  const usdOffers = game.usdOffers.filter((offer) =>
    stores.has(offer.storeKey),
  );
  const steamBr = stores.has(STEAM.key) ? enrichment.steamBr : undefined;

  const offers = steamBr
    ? [
        ...usdOffers.filter((offer) => offer.storeKey !== STEAM.key),
        {
          storeKey: STEAM.key,
          storeName: STEAM.name,
          price: brl(steamBr.finalBrl),
          regular: brl(steamBr.initialBrl),
          cutPercent: steamBr.discountPercent,
          url: `https://store.steampowered.com/app/${game.steamAppId}/`,
        },
      ]
    : usdOffers;

  return {
    offers,
    historicalLow:
      enrichment.cheapsharkLowUsd === undefined
        ? null
        : usd(enrichment.cheapsharkLowUsd),
    comparablePrice: minPrice(usdOffers),
  };
}

/** Cheapest in reais first; without an exchange rate, the deepest discount first. */
function compareCost(usdToBrl: number | null): (a: Offer, b: Offer) => number {
  const cost = (offer: Offer): number => {
    if (usdToBrl === null) return -offer.cutPercent;
    return offer.price.currency === 'BRL'
      ? offer.price.amount
      : offer.price.amount * usdToBrl;
  };
  return (a, b) => cost(a) - cost(b);
}

function minPrice(offers: readonly Offer[]): number | null {
  return offers.length
    ? Math.min(...offers.map((offer) => offer.price.amount))
    : null;
}

const brl = (amount: number): Money => ({ amount, currency: 'BRL' });
const usd = (amount: number): Money => ({ amount, currency: 'USD' });
const steamHeader = (appId: string): string =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;
