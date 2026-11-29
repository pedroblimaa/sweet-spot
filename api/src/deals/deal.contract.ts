/**
 * Shapes the API returns. The web app imports this file directly (the
 * `@contract` path in web/tsconfig.json), so keep it type-only, with no imports.
 */

export type Currency = 'USD' | 'BRL';

export interface Money {
  amount: number;
  currency: Currency;
}

export type StoreKind = 'official' | 'reseller';

export interface StoreInfo {
  key: string;
  name: string;
  kind: StoreKind;
  selectedByDefault: boolean;
  /** False for stores only IsThereAnyDeal lists while its key is not set. */
  available: boolean;
}

export interface Offer {
  storeKey: string;
  storeName: string;
  price: Money;
  regular: Money;
  cutPercent: number;
  url: string;
}

/** Lowest grey-market key shop price; shown beside the ranking, never inside it. */
export interface KeyshopOffer {
  price: Money;
  url: string;
}

export interface Quality {
  /** 0–100 blend of Metacritic and Steam reviews; what the cut is checked against. */
  score: number;
  metacritic: number | null;
  steamPercent: number | null;
  steamCount: number;
  steamLabel: string | null;
}

export interface RankBreakdown {
  /** 0–100, what the list is sorted by. */
  score: number;
  /** 0–1 quality before its weight, penalized for missing ratings. The filter uses Quality.score. */
  quality: number;
  /** 0–1 log-scaled Steam review count before its weight. */
  popularity: number;
  /** 0–1 discount before its weight; excludes price history. */
  deal: number;
  /** 0–1 age-based recency before its weight; null receives no recency bonus. */
  recency: number | null;
  /** 1 means the price is at its all-time low. Only breaks score ties. */
  historyRatio: number | null;
}

export interface RankedDeal {
  id: string;
  title: string;
  coverUrl: string;
  /** Smaller CheapShark capsule for when the Steam header is missing; null when there is no second image. */
  coverFallbackUrl: string | null;
  steamAppId: string | null;
  releaseYear: number | null;
  /** Steam genres in Portuguese, up to three; empty while unknown. */
  genres: string[];
  quality: Quality;
  best: Offer;
  otherOffers: Offer[];
  historicalLow: Money | null;
  atHistoricalLow: boolean;
  keyshop: KeyshopOffer | null;
  rank: RankBreakdown;
}

export interface SourceStatus {
  cheapshark: boolean;
  steamBr: boolean;
  itad: boolean;
  ggdeals: boolean;
}

export interface DealsResponse {
  generatedAt: string;
  usdToBrl: { rate: number; date: string } | null;
  sources: SourceStatus;
  candidates: number;
  /**
   * False when a slow source (price history, genres, exchange rate) didn't
   * answer in time. The ranking is still usable; asking again shortly gets the rest.
   */
  complete: boolean;
  deals: RankedDeal[];
}
