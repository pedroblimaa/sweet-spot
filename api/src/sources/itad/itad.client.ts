import { Injectable } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { createLimiter, fetchJson } from '../../common/http/fetch-json.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { ITAD_SHOP_IDS, STEAM } from '../../stores/store-catalog.js';

const BASE_URL = 'https://api.isthereanydeal.com';
const IDS_PER_REQUEST = 200;

interface ItadPrice {
  amount: number;
  currency: string;
}

interface ItadOffer {
  shopId: number;
  price: number;
  regular: number;
  cutPercent: number;
  url: string;
}

export interface ItadGamePrices {
  offers: ItadOffer[];
  historyLowBrl: number | null;
}

interface PricesResponseItem {
  id: string;
  historyLow: { all: ItadPrice | null };
  deals: { shop: { id: number }; price: ItadPrice; regular: ItadPrice; cut: number; url: string }[];
}

/**
 * Brazilian prices from IsThereAnyDeal, including Nuuvem and the all-time low
 * in BRL. Disabled until ITAD_API_KEY is set in api/.env.
 */
@Injectable()
export class ItadClient {
  private readonly apiKey: string | undefined;
  private readonly idCache = new TtlCache<string | null>(7 * 24 * HOUR);
  private readonly priceCache = new TtlCache<ItadGamePrices | null>(1 * HOUR);
  private readonly limit = createLimiter(2);

  constructor(config: ConfigService<Env, true>) {
    this.apiKey = config.get('ITAD_API_KEY');
  }

  get enabled(): boolean {
    return this.apiKey !== undefined;
  }

  /** Keyed by Steam app id. Empty when the client is disabled. */
  async brazilPrices(steamAppIds: readonly string[]): Promise<Map<string, ItadGamePrices>> {
    if (!this.enabled) return new Map();

    const itadIds = await this.idCache.getMany(steamAppIds, IDS_PER_REQUEST, async (appIds) => {
      const response = await this.post<Record<string, string | null>>(
        `/lookup/id/shop/${STEAM.itadId}/v1`,
        appIds.map((id) => `app/${id}`),
      );
      return new Map(appIds.flatMap((id) => {
        const itadId = response[`app/${id}`];
        return itadId ? [[id, itadId] as const] : [];
      }));
    });

    const prices = await this.priceCache.getMany([...new Set(itadIds.values())], IDS_PER_REQUEST, async (ids) => {
      const items = await this.post<PricesResponseItem[]>(`/games/prices/v3?country=BR&shops=${ITAD_SHOP_IDS.join(',')}`, ids);
      return new Map(items.map((item) => [item.id, toGamePrices(item)]));
    });

    return new Map(
      [...itadIds].flatMap(([appId, itadId]) => {
        const price = prices.get(itadId);
        return price ? [[appId, price] as const] : [];
      }),
    );
  }

  private post<T>(path: string, body: unknown): Promise<T> {
    const separator = path.includes('?') ? '&' : '?';
    return this.limit(() => fetchJson<T>(`${BASE_URL}${path}${separator}key=${this.apiKey}`, { method: 'POST', body }));
  }
}

function toGamePrices(item: PricesResponseItem): ItadGamePrices {
  const offers = item.deals
    .filter((deal) => deal.price.currency === 'BRL')
    .map((deal) => ({
      shopId: deal.shop.id,
      price: deal.price.amount,
      regular: deal.regular.amount,
      cutPercent: deal.cut,
      url: deal.url,
    }));
  const low = item.historyLow.all;
  return { offers, historyLowBrl: low?.currency === 'BRL' ? low.amount : null };
}
