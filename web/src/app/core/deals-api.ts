import type { HttpResourceRequest } from '@angular/common/http';
import type { RankingFilters } from './ranking-filters';

/** GET /api/deals for the given filters (proxied to the NestJS API in development). */
export function dealsRequest(filters: RankingFilters): HttpResourceRequest {
  return {
    url: '/api/deals',
    params: {
      minScore: filters.minScore,
      minDiscount: filters.minDiscount,
      ...(filters.stores ? { stores: filters.stores.join(',') } : {}),
    },
  };
}

export const STORES_URL = '/api/stores';
