import { Controller, Get, Inject, Query } from '@nestjs/common';
import { z } from 'zod';
import { Ps5DealsService } from '../ps5/ps5-deals.service.js';
import type { DealsResponse, StoreInfo } from './deal.contract.js';
import { dealsQuery, type DealsQuery } from './deals.query.js';
import { DealsService } from './deals.service.js';
import { ItadClient } from '../sources/itad/itad.client.js';
import { STORES, toStoreInfo } from '../stores/store-catalog.js';

/** Lets Vercel's CDN reuse a full ranking for 15 min, so a cold function rarely makes anyone wait. */
const CDN_CACHE = 'max-age=900, stale-while-revalidate=3600';
/**
 * An incomplete ranking (a slow source still loading) is never cached; the page
 * asks again soon. Neither is one built from data that is not ready (PS5 still
 * collecting, stale or not configured), so the fix shows up on the next visit.
 */
const NO_CDN_CACHE = 'no-store';
const storesQuery = z.object({ platform: z.enum(['pc', 'ps5']).default('pc') });

@Controller()
export class DealsController {
  constructor(
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(ItadClient) private readonly itad: ItadClient,
    @Inject(Ps5DealsService) private readonly ps5: Ps5DealsService,
  ) {}

  @Get('deals')
  async list(
    @Query({ schema: dealsQuery }) query: DealsQuery,
  ): Promise<Response> {
    const ranking: DealsResponse =
      query.platform === 'ps5'
        ? await this.ps5.rank(query)
        : await this.deals.rank(query);
    return Response.json(ranking, {
      headers: {
        'Vercel-CDN-Cache-Control': cacheable(ranking)
          ? CDN_CACHE
          : NO_CDN_CACHE,
      },
    });
  }

  /** Answers without login (see proxy.ts) so a deploy can be checked from the command line. */
  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('stores')
  stores(
    @Query({ schema: storesQuery }) query: z.infer<typeof storesQuery>,
  ): StoreInfo[] {
    if (query.platform === 'ps5') return this.ps5.stores();
    return STORES.map((store) => toStoreInfo(store, this.itad.enabled));
  }
}

function cacheable(ranking: DealsResponse): boolean {
  return ranking.complete && ranking.availability === 'ready';
}
