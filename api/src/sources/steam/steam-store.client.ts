import { Injectable } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { createLimiter, fetchJson, sleep } from '../../common/http/fetch-json.js';

/** Steam answers price-only lookups for many apps at once; keep batches modest. */
const APPS_PER_REQUEST = 40;
/** Genres show at most this many per game, in Steam's order. */
const MAX_GENRES = 3;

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

export interface GenresResponse {
  [appId: string]: { success: boolean; data?: { genres?: { description: string }[] } | [] } | undefined;
}

/** Brazilian Steam prices from the public store endpoint (no key needed). */
@Injectable()
export class SteamStoreClient {
  private readonly cache = new TtlCache<SteamBrPrice | null>(6 * HOUR);
  private readonly limit = createLimiter(2);
  private readonly genreCache = new TtlCache<string[]>(7 * 24 * HOUR);
  private readonly genreLimit = createLimiter(4);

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

  /**
   * Genre names in Portuguese. Steam takes one app per request when filtering
   * by anything but price, so this waits at most `budgetMs`: apps still loading
   * are left out now and come from the cache on the next call.
   */
  async genres(appIds: readonly string[], budgetMs: number): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    const loads = [...new Set(appIds)].map((id) =>
      this.genreCache
        .getOrLoad(id, () =>
          this.genreLimit(() =>
            fetchJson<GenresResponse>(`https://store.steampowered.com/api/appdetails?appids=${id}&l=brazilian&filters=genres`),
          ).then((response) => toGenres(response[id])),
        )
        .then((genres) => {
          if (genres.length) found.set(id, genres);
        })
        .catch(() => undefined),
    );
    await Promise.race([Promise.all(loads), sleep(budgetMs)]);
    return new Map(found);
  }
}

export function toGenres(entry: GenresResponse[string]): string[] {
  const data = entry?.success ? entry.data : undefined;
  const genres = data && !Array.isArray(data) ? (data.genres ?? []) : [];
  return genres.map((genre) => genre.description).slice(0, MAX_GENRES);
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
