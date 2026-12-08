import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import {
  createLimiter,
  fetchJson,
  fetchText,
  UpstreamError,
} from '../../common/http/fetch-json.js';
import { ConceptGoneError, parsePsProducts } from './playstation.parser.js';

export { ConceptGoneError };
import type { PsProduct } from '../../ps5/ps5.types.js';

const CATALOG_ID = '28c9c2b2-cecc-415c-9a08-482a605cb104';
export const CATALOG_PAGE_SIZE = 24;
interface CatalogItem {
  id: string;
  price?: {
    discountText?: string;
    discountedPrice?: string;
    isTiedToSubscription?: boolean;
  };
  products?: { id: string }[];
}
interface CatalogResponse {
  errors?: { message: string }[];
  data?: {
    categoryGridRetrieve?: {
      concepts: CatalogItem[];
      products: CatalogItem[];
      pageInfo: {
        isLast: boolean;
        offset: number;
        size: number;
        totalCount: number;
      };
    };
  };
}

@Injectable()
export class PlaystationClient {
  private readonly pages = new TtlCache<{
    concepts: { id: string; priority: number }[];
    last: boolean;
  }>(HOUR);
  private readonly details = new TtlCache<PsProduct[]>(HOUR);
  private readonly limit = createLimiter(2, 150);

  constructor(
    @Inject(ConfigService) private readonly config: ConfigService<Env, true>,
  ) {}

  catalogPage(
    offset: number,
  ): Promise<{ concepts: { id: string; priority: number }[]; last: boolean }> {
    return this.pages.getOrLoad(String(offset), async () => {
      const params = new URLSearchParams({
        operationName: 'categoryGridRetrieve',
        variables: JSON.stringify({
          id: CATALOG_ID,
          pageArgs: { size: CATALOG_PAGE_SIZE, offset },
          sortBy: null,
          filterBy: [],
          facetOptions: [],
        }),
        extensions: JSON.stringify({
          persistedQuery: {
            version: 1,
            sha256Hash: this.config.get('PS_STORE_QUERY_HASH'),
          },
        }),
      });
      const result = await this.limit(() =>
        fetchJson<CatalogResponse>(
          `https://web.np.playstation.com/api/graphql/v1//op?${params}`,
          {
            headers: {
              'x-psn-store-locale-override': 'pt-BR',
              'apollo-require-preflight': 'true',
              'Accept-Language': 'pt-BR,pt;q=0.9',
            },
          },
        ),
      );
      const grid = result.data?.categoryGridRetrieve;
      if (result.errors?.length || !grid || !Array.isArray(grid.concepts))
        throw new Error('PS Store catalog query changed or failed');
      // The concept list lacks platform fields. PPSA identifiers reduce detail requests;
      // the detail parser still verifies PS5 availability explicitly.
      const concepts = grid.concepts
        .filter((c) => c.products?.some((p) => p.id.includes('-PPSA')))
        .map((c) => ({ id: c.id, priority: c.price?.discountText ? 1 : 0 }));
      if (!grid.concepts.length && !grid.pageInfo.isLast)
        throw new Error('PS Store returned an incomplete catalog page');
      return { concepts, last: grid.pageInfo.isLast };
    });
  }

  products(conceptId: string): Promise<PsProduct[]> {
    if (!/^\d+$/.test(conceptId))
      throw new Error('Invalid PS Store concept id');
    return this.details.getOrLoad(conceptId, () =>
      this.limit(async () =>
        parsePsProducts(await this.conceptPage(conceptId), conceptId),
      ),
    );
  }

  private async conceptPage(conceptId: string): Promise<string> {
    try {
      return await fetchText(
        `https://store.playstation.com/pt-br/concept/${conceptId}`,
        { headers: { Accept: 'text/html', 'Accept-Language': 'pt-BR' } },
      );
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404)
        throw new ConceptGoneError(conceptId);
      throw error;
    }
  }
}
