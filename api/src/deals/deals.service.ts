import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type {
  DealsResponse,
  Quality,
  RankedDeal,
  SourceStatus,
} from './deal.contract.js';
import { assembleDeal, type Enrichment } from './deal-assembler.js';
import { sleep } from '../common/http/fetch-json.js';
import { currentYearInBrazil } from '../common/time/brazil.js';
import { dealsQuery, type DealsQuery } from './deals.query.js';
import { groupCandidates, type GameCandidate } from './game-candidates.js';
import { rateQuality } from '../ranking/quality.js';
import { compareRankedDeals } from '../ranking/rank-score.js';
import {
  CheapsharkClient,
  type CheapsharkDeal,
} from '../sources/cheapshark/cheapshark.client.js';
import { ExchangeRateClient } from '../sources/exchange/exchange-rate.client.js';
import { GgDealsClient } from '../sources/ggdeals/ggdeals.client.js';
import { ItadClient } from '../sources/itad/itad.client.js';
import { SteamStoreClient } from '../sources/steam/steam-store.client.js';

/** The score slider's floor; warming up at it means no slider position waits on upstream. */
const LOWEST_SCORE_CUT = 60;
/** Sources slower than this get a log line, so a stalled upstream is easy to spot. */
const SLOW_SOURCE_MS = 3_000;
/**
 * How long a response waits on the slow, optional sources. What isn't back by
 * then keeps loading into the caches, and the response says it's incomplete.
 */
const HISTORY_BUDGET_MS = 6_000;
const GENRES_BUDGET_MS = 1_500;
const RATE_BUDGET_MS = 4_000;

interface RatedGame {
  game: GameCandidate;
  quality: Quality;
}

@Injectable()
export class DealsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DealsService.name);
  /** Grouping and rating depend only on the pool, so they run once per pool refresh. */
  private readonly ratedByPool = new WeakMap<CheapsharkDeal[], RatedGame[]>();

  constructor(
    private readonly cheapshark: CheapsharkClient,
    private readonly steam: SteamStoreClient,
    private readonly itad: ItadClient,
    private readonly ggdeals: GgDealsClient,
    private readonly exchange: ExchangeRateClient,
  ) {}

  /** Fills the caches in the background so the first page load is quick. */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    const started = Date.now();
    this.rank(dealsQuery.parse({ minScore: LOWEST_SCORE_CUT }))
      .then((result) =>
        this.logger.log(
          `Warm-up ranked ${result.deals.length} deals in ${Date.now() - started} ms`,
        ),
      )
      .catch((error: Error) =>
        this.logger.warn(`Warm-up failed: ${error.message}`),
      );
  }

  /** PC ranking; the PS5 one lives in Ps5DealsService. */
  async rank(query: DealsQuery): Promise<DealsResponse> {
    const [pool, rate] = await Promise.all([
      this.cheapshark.candidatePool(),
      Promise.race([
        this.exchange.usdToBrl(),
        sleep(RATE_BUDGET_MS).then(() => undefined),
      ]),
    ]);

    const rated = this.ratedGames(pool).filter(
      ({ quality }) => quality.score >= query.minScore,
    );
    const {
      enrichments,
      sources,
      complete: enriched,
    } = await this.enrich(rated.map((entry) => entry.game));
    const options = {
      minDiscount: query.minDiscount,
      stores: new Set(query.stores),
      // undefined: the rate was still loading at the deadline; null: it failed.
      usdToBrl: rate?.rate ?? null,
      currentYear: currentYearInBrazil(),
    };

    const ranked = rated
      .flatMap(({ game, quality }) => {
        const deal = assembleDeal(
          game,
          quality,
          enrichments.get(game.id) ?? {},
          options,
        );
        return deal ? [{ deal, editionKey: game.editionKey }] : [];
      })
      .sort((a, b) => compareRankedDeals(a.deal, b.deal));

    const { deals, complete: withAllGenres } = await this.withGenres(
      onePerEdition(ranked, query.limit),
    );

    return {
      platform: 'pc',
      availability: 'ready',
      generatedAt: new Date().toISOString(),
      usdToBrl: rate ?? null,
      sources,
      candidates: rated.length,
      complete: enriched && withAllGenres && rate !== undefined,
      deals,
    };
  }

  /** Genres are only fetched for the games that made the list, one Steam call each. */
  private async withGenres(
    deals: RankedDeal[],
  ): Promise<{ deals: RankedDeal[]; complete: boolean }> {
    const appIds = deals.flatMap((deal) =>
      deal.steamAppId ? [deal.steamAppId] : [],
    );
    const { values, complete } = await this.steam.genres(
      appIds,
      GENRES_BUDGET_MS,
    );
    return {
      deals: deals.map((deal) => ({
        ...deal,
        genres: values.get(deal.steamAppId ?? '') ?? [],
      })),
      complete,
    };
  }

  private ratedGames(pool: CheapsharkDeal[]): RatedGame[] {
    let rated = this.ratedByPool.get(pool);
    if (!rated) {
      rated = groupCandidates(pool, (dealId) =>
        this.cheapshark.dealUrl(dealId),
      ).flatMap((game) => {
        const quality = rateQuality(game.qualityInput);
        return quality ? [{ game, quality }] : [];
      });
      this.ratedByPool.set(pool, rated);
    }
    return rated;
  }

  /**
   * Asks every optional source in parallel. A source that fails is logged and
   * reported as off; the ranking still comes back with what the others gave.
   */
  private async enrich(games: readonly GameCandidate[]): Promise<{
    enrichments: Map<string, Enrichment>;
    sources: SourceStatus;
    complete: boolean;
  }> {
    const appIds = [
      ...new Set(
        games.flatMap((game) => (game.steamAppId ? [game.steamAppId] : [])),
      ),
    ];
    const settle = async <T>(
      name: string,
      load: Promise<Map<string, T>>,
    ): Promise<Map<string, T> | null> => {
      const started = Date.now();
      try {
        return await load;
      } catch (error) {
        this.logger.warn(`${name} failed: ${(error as Error).message}`);
        return null;
      } finally {
        const ms = Date.now() - started;
        if (ms > SLOW_SOURCE_MS)
          this.logger.log(`${name} took ${ms} ms for ${games.length} games`);
      }
    };

    const [lows, steamBr, itad, keyshops] = await Promise.all([
      this.cheapshark.historicalLows(
        games.map((game) => game.cheapsharkGameId),
        HISTORY_BUDGET_MS,
      ),
      settle('Steam BR', this.steam.brazilPrices(appIds)),
      settle('IsThereAnyDeal', this.itad.brazilPrices(appIds)),
      settle('GG.deals', this.ggdeals.keyshopPrices(appIds)),
    ]);

    const enrichments = new Map<string, Enrichment>();
    for (const game of games) {
      const appId = game.steamAppId ?? '';
      enrichments.set(game.id, {
        cheapsharkLowUsd: lows.values.get(game.cheapsharkGameId),
        steamBr: steamBr?.get(appId),
        itad: itad?.get(appId),
        keyshop: keyshops?.get(appId),
      });
    }

    if (!lows.complete)
      this.logger.log(
        `CheapShark history incomplete after ${HISTORY_BUDGET_MS} ms; answering without it`,
      );

    return {
      enrichments,
      complete: lows.complete,
      sources: {
        cheapshark: true,
        steamBr: steamBr !== null,
        itad: this.itad.enabled && itad !== null,
        ggdeals: this.ggdeals.enabled && keyshops !== null,
      },
    };
  }
}

/** Keeps the best-ranked entry per edition ("X" vs "X GOTY") and stops at `limit`. */
function onePerEdition(
  ranked: readonly { deal: RankedDeal; editionKey: string }[],
  limit: number,
): RankedDeal[] {
  const seen = new Set<string>();
  const kept: RankedDeal[] = [];
  for (const { deal, editionKey } of ranked) {
    if (kept.length === limit) break;
    if (seen.has(editionKey)) continue;
    seen.add(editionKey);
    kept.push(deal);
  }
  return kept;
}
