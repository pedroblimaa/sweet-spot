import { Controller, Get, Query } from '@nestjs/common';
import type { DealsResponse, StoreInfo } from './deal.contract.js';
import { dealsQuery, type DealsQuery } from './deals.query.js';
import { DealsService } from './deals.service.js';
import { ItadClient } from '../sources/itad/itad.client.js';
import { STORES, toStoreInfo } from '../stores/store-catalog.js';

/** Lets Vercel's CDN reuse a full ranking for 15 min, so a cold function rarely makes anyone wait. */
const CDN_CACHE = 'max-age=900, stale-while-revalidate=3600';
/** An incomplete ranking (a slow source still loading) is never cached; the page asks again soon. */
const NO_CDN_CACHE = 'no-store';

@Controller()
export class DealsController {
  constructor(
    private readonly deals: DealsService,
    private readonly itad: ItadClient,
  ) {}

  @Get('deals')
  async list(@Query({ schema: dealsQuery }) query: DealsQuery): Promise<Response> {
    const ranking: DealsResponse = await this.deals.rank(query);
    return Response.json(ranking, {
      headers: { 'Vercel-CDN-Cache-Control': ranking.complete ? CDN_CACHE : NO_CDN_CACHE },
    });
  }

  /** Answers without login (see proxy.ts) so a deploy can be checked from the command line. */
  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('stores')
  stores(): StoreInfo[] {
    return STORES.map((store) => toStoreInfo(store, this.itad.enabled));
  }
}
