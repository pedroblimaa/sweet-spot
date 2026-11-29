import { Controller, Get, Header, Query } from '@nestjs/common';
import type { DealsResponse, StoreInfo } from './deal.contract.js';
import { dealsQuery, type DealsQuery } from './deals.query.js';
import { DealsService } from './deals.service.js';
import { ItadClient } from '../sources/itad/itad.client.js';
import { STORES, toStoreInfo } from '../stores/store-catalog.js';

/** Lets Vercel's CDN reuse a ranking for 15 min, so a cold function rarely makes anyone wait. */
const CDN_CACHE = 'max-age=900, stale-while-revalidate=3600';

@Controller()
export class DealsController {
  constructor(
    private readonly deals: DealsService,
    private readonly itad: ItadClient,
  ) {}

  @Get('deals')
  @Header('Vercel-CDN-Cache-Control', CDN_CACHE)
  list(@Query({ schema: dealsQuery }) query: DealsQuery): Promise<DealsResponse> {
    return this.deals.rank(query);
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
