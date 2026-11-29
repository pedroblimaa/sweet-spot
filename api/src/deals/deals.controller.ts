import { Controller, Get, Query } from '@nestjs/common';
import type { DealsResponse, StoreInfo } from './deal.contract.js';
import { dealsQuery, type DealsQuery } from './deals.query.js';
import { DealsService } from './deals.service.js';
import { ItadClient } from '../sources/itad/itad.client.js';
import { STORES, toStoreInfo } from '../stores/store-catalog.js';

@Controller()
export class DealsController {
  constructor(
    private readonly deals: DealsService,
    private readonly itad: ItadClient,
  ) {}

  @Get('deals')
  list(@Query({ schema: dealsQuery }) query: DealsQuery): Promise<DealsResponse> {
    return this.deals.rank(query);
  }

  @Get('stores')
  stores(): StoreInfo[] {
    return STORES.map((store) => toStoreInfo(store, this.itad.enabled));
  }
}
