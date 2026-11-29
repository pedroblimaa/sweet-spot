import { Injectable } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { createLimiter, fetchJson } from '../../common/http/fetch-json.js';

/** Steam answers price-only lookups for many apps at once; keep batches modest. */
const APPS_PER_REQUEST = 40;

export interface SteamBrPrice {
  finalBrl: number;
  initialBrl: number;
  discountPercent: number;
}

interface AppDetailsResponse {
  [appId: string]:
    | {
        success: boolean;
        data?: { price_overview?: { currency: string; initial: number; final: number; discount_percent: number } } | [];
      }
    | undefined;
}

/** Brazilian Steam prices from the public store endpoint (no key needed). */
@Injectable()
export class SteamStoreClient {
  private readonly cache = new TtlCache<SteamBrPrice | null>(6 * HOUR);
  private readonly limit = createLimiter(2);

  brazilPrices(appIds: readonly string[]): Promise<Map<string, SteamBrPrice>> {
    return this.cache.getMany(appIds, APPS_PER_REQUEST, async (ids) => {
      const url = `https://store.steampowered.com/api/appdetails?appids=${ids.join(',')}&cc=br&filters=price_overview`;
      const response = await this.limit(() => fetchJson<AppDetailsResponse>(url));
      return new Map(
        ids.flatMap((id) => {
          const price = toBrPrice(response[id]);
          return price ? [[id, price] as const] : [];
        }),
      );
    });
  }
}

function toBrPrice(entry: AppDetailsResponse[string]): SteamBrPrice | null {
  const data = entry?.success ? entry.data : undefined;
  const overview = data && !Array.isArray(data) ? data.price_overview : undefined;
  if (!overview || overview.currency !== 'BRL') return null;
  return {
    finalBrl: overview.final / 100,
    initialBrl: overview.initial / 100,
    discountPercent: overview.discount_percent,
  };
}
