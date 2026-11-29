import { Injectable, Logger } from '@nestjs/common';
import { HOUR, MINUTE, TtlCache } from '../../common/cache/ttl-cache.js';
import { chunk, createLimiter, fetchJson } from '../../common/http/fetch-json.js';
import { collectWithin, type BudgetedResult } from '../../common/http/within-budget.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { CHEAPSHARK_STORE_IDS } from '../../stores/store-catalog.js';

const BASE_URL = 'https://www.cheapshark.com/api/1.0';
const PAGE_SIZE = 60;
const GAMES_PER_LOOKUP = 25;

/** Pool thresholds are loose on purpose: the user's own cut is applied later, without refetching. */
const POOL_MIN_METACRITIC = 70;
const POOL_MIN_STEAM_RATING = 85;
const TOP_METACRITIC = 85;

/** Raw deal row; CheapShark sends every number as a string. */
export interface CheapsharkDeal {
  title: string;
  dealID: string;
  storeID: string;
  gameID: string;
  salePrice: string;
  normalPrice: string;
  savings: string;
  metacriticScore: string;
  steamRatingText: string | null;
  steamRatingPercent: string;
  steamRatingCount: string;
  steamAppID: string | null;
  releaseDate: number;
  thumb: string;
}

interface PoolPass {
  filter: Record<string, number>;
  sortBy: string;
  pages: number;
}

interface GameLookupResponse {
  [gameId: string]: { cheapestPriceEver: { price: string } | null } | undefined;
}

@Injectable()
export class CheapsharkClient {
  private readonly logger = new Logger(CheapsharkClient.name);
  /** Served stale while it refreshes, so no request waits on a pool rebuild after startup. */
  private readonly poolCache = new TtlCache<CheapsharkDeal[]>(30 * MINUTE, { serveStale: true });
  private readonly lowCache = new TtlCache<number | null>(12 * HOUR);
  /** Two requests at a time, a quarter second apart: quick, and still gentle on a free API. */
  private readonly limit = createLimiter(2, 250);
  private readonly passes: readonly PoolPass[];

  constructor(config: ConfigService<Env, true>) {
    this.passes = [
      // Cheap and good, by CheapShark's own deal rating.
      { filter: { metacritic: POOL_MIN_METACRITIC }, sortBy: 'Deal Rating', pages: config.get('CHEAPSHARK_METACRITIC_PAGES') },
      // Top games on modest sales, which the deal rating would crowd out.
      { filter: { metacritic: TOP_METACRITIC }, sortBy: 'Metacritic', pages: config.get('CHEAPSHARK_TOP_PAGES') },
      // Games with Steam reviews but no Metacritic score (filtered below).
      { filter: { steamRating: POOL_MIN_STEAM_RATING }, sortBy: 'Deal Rating', pages: config.get('CHEAPSHARK_STEAM_PAGES') },
    ];
  }

  /** Deals on sale for well-reviewed games across every catalogue store, merged by deal id. */
  candidatePool(): Promise<CheapsharkDeal[]> {
    return this.poolCache.getOrLoad('pool', async () => {
      const rows = (await Promise.all(this.passes.map((pass) => this.fetchPass(pass)))).flat();
      const pool = new Map(rows.map((deal) => [deal.dealID, deal]));
      this.logger.log(`Pool: ${pool.size} deals`);
      return [...pool.values()];
    });
  }

  /** All-time lowest USD price per CheapShark game id. */
  /**
   * All-time lowest US price per game. CheapShark can get slow under load, so
   * this waits at most `budgetMs`; slower lookups finish into the cache.
   */
  historicalLows(gameIds: readonly string[], budgetMs: number): Promise<BudgetedResult<number>> {
    const batches = chunk([...new Set(gameIds)], GAMES_PER_LOOKUP).map((batch) =>
      this.lowCache.getMany(batch, GAMES_PER_LOOKUP, async (ids) => {
        const response = await this.limit(() => fetchJson<GameLookupResponse>(`${BASE_URL}/games?ids=${ids.join(',')}`));
        const lows = new Map<string, number>();
        for (const id of ids) {
          const price = Number(response[id]?.cheapestPriceEver?.price);
          if (price > 0) lows.set(id, price);
        }
        return lows;
      }),
    );
    return collectWithin(batches, budgetMs);
  }

  dealUrl(dealId: string): string {
    // CheapShark asks API users to link through its redirect.
    return `https://www.cheapshark.com/redirect?dealID=${dealId}`;
  }

  private async fetchPass({ filter, sortBy, pages }: PoolPass): Promise<CheapsharkDeal[]> {
    const pageRequests = Array.from({ length: pages }, (_, page) => {
      const params = new URLSearchParams({
        storeID: CHEAPSHARK_STORE_IDS.join(','),
        onSale: '1',
        sortBy,
        pageSize: String(PAGE_SIZE),
        pageNumber: String(page),
        ...Object.fromEntries(Object.entries(filter).map(([k, v]) => [k, String(v)])),
      });
      return this.limit(() => fetchJson<CheapsharkDeal[]>(`${BASE_URL}/deals?${params}`));
    });
    const rows = (await Promise.all(pageRequests)).flat();
    // The Steam pass only exists to catch games without a Metacritic score.
    return 'steamRating' in filter ? rows.filter((deal) => Number(deal.metacriticScore) === 0) : rows;
  }
}
