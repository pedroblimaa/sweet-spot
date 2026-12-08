/**
 * Shapes the API returns. The web app imports this file directly (the
 * `@contract` path in web/tsconfig.json), so keep it type-only, with no imports.
 */

export type Currency = 'USD' | 'BRL';
export type Platform = 'pc' | 'ps5';

export interface PlayerRating {
  source: 'steam' | 'playstation';
  percentPositive: number;
  count: number;
  label: string | null;
}

export interface HistoryReference {
  source: 'psprices' | 'observed';
  sourceUrl: string | null;
  since: string;
  lowestAt: string;
}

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
  subscription?: 'ps-plus';
}

/** Lowest grey-market key shop price; shown beside the ranking, never inside it. */
export interface KeyshopOffer {
  price: Money;
  url: string;
}

export interface Quality {
  /** 0–100 blend of Metacritic and player reviews; what the cut is checked against. */
  score: number;
  metacritic: number | null;
  /** Steam reviews on PC, PS Store star ratings on PS5; null when there are none. */
  players: PlayerRating | null;
}

export interface RankBreakdown {
  /** 0–100, what the list is sorted by. */
  score: number;
  /** 0–1 quality before its weight, penalized for missing ratings. The filter uses Quality.score. */
  quality: number;
  /** 0–1 log-scaled player review count before its weight. */
  popularity: number;
  /** 0–1 discount before its weight; excludes price history. */
  deal: number;
  /** 0–1 age-based recency before its weight; null receives no recency bonus. */
  recency: number | null;
  /** 1 means the price is at its all-time low. Only breaks score ties. */
  historyRatio: number | null;
}

export interface RankedDeal {
  platform: Platform;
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
  history?: HistoryReference | null;
  keyshop: KeyshopOffer | null;
  rank: RankBreakdown;
}

export interface SourceStatus {
  cheapshark: boolean;
  steamBr: boolean;
  itad: boolean;
  ggdeals: boolean;
  playstation?: boolean;
  metacritic?: boolean;
  history?: boolean;
}

export interface DealsResponse {
  platform: Platform;
  /** PC is always ready; PS5 reads collected data, which may be missing or old. */
  availability: 'ready' | 'not-configured' | 'collecting' | 'stale';
  checkedAt?: string | null;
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
