import type { PlayerRating } from '../deals/deal.contract.js';

export type PriceKind = 'regular' | 'ps-plus';

export const PS5_JOBS = ['prices', 'metadata'] as const;
export type Ps5Job = (typeof PS5_JOBS)[number];

export interface PsPrice {
  kind: PriceKind;
  cents: number;
  regularCents: number;
  discount: number;
  endsAt: string | null;
}

export interface PsProduct {
  id: string;
  conceptId: string;
  title: string;
  invariantTitle: string;
  edition: string;
  coverUrl: string;
  releaseYear: number | null;
  genres: string[];
  players: PlayerRating | null;
  prices: PsPrice[];
}

export interface StoredProduct extends PsProduct {
  checkedAt: string;
  metacritic: number | null;
  metacriticUrl: string | null;
  metadataAt: string | null;
}

export interface HistoricalMinimum {
  productId: string;
  kind: PriceKind;
  cents: number;
  lowestAt: string;
  since: string;
  source: 'observed' | 'psprices';
  sourceUrl: string | null;
  observations: number;
}

export interface ExternalMapping {
  productId: string;
  metacriticUrl?: string;
  historyUrl?: string;
}
