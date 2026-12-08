import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  DealsResponse,
  SourceStatus,
  StoreInfo,
} from '../deals/deal.contract.js';
import type { DealsQuery } from '../deals/deals.query.js';
import { TtlCache } from '../common/cache/ttl-cache.js';
import { currentYearInBrazil } from '../common/time/brazil.js';
import { Ps5Repository } from './persistence/ps5.repository.js';
import { ps5Availability } from './ps5-availability.js';
import { rankPs5 } from './ps5-ranking.js';
import type { HistoricalMinimum, StoredProduct } from './ps5.types.js';

/** Prices change once a day; a short cache keeps filter changes off the database. */
const READ_CACHE_MS = 5 * 60_000;

const PLAYSTATION_STORE: Omit<StoreInfo, 'available'> = {
  key: 'playstation',
  name: 'PlayStation Store',
  kind: 'official',
  selectedByDefault: true,
};

interface Snapshot {
  products: StoredProduct[];
  minima: HistoricalMinimum[];
  latestCheck: string | null;
  availability: DealsResponse['availability'];
}

@Injectable()
export class Ps5DealsService {
  private readonly logger = new Logger(Ps5DealsService.name);
  private readonly snapshots = new TtlCache<Snapshot>(READ_CACHE_MS);

  constructor(
    @Inject(Ps5Repository) private readonly repository: Ps5Repository,
  ) {}

  stores(): StoreInfo[] {
    return [{ ...PLAYSTATION_STORE, available: this.repository.configured }];
  }

  async rank(query: DealsQuery): Promise<DealsResponse> {
    const generatedAt = new Date().toISOString();
    if (!this.repository.configured)
      return emptyResponse(generatedAt, 'not-configured');
    let snapshot: Snapshot;
    try {
      snapshot = await this.snapshot(query.minDiscount, query.includePsPlus);
    } catch (error) {
      this.logger.warn(`PS5 read failed: ${(error as Error).message}`);
      // Incomplete: the page asks again soon, and the controller does not cache it.
      return { ...emptyResponse(generatedAt, 'stale'), complete: false };
    }
    const deals = rankPs5(snapshot.products, snapshot.minima, {
      ...query,
      currentYear: currentYearInBrazil(),
      now: generatedAt,
    });
    return {
      ...emptyResponse(generatedAt, snapshot.availability),
      checkedAt: snapshot.latestCheck,
      candidates: snapshot.products.length,
      deals,
      sources: sourceStatus(snapshot),
    };
  }

  private snapshot(
    minDiscount: number,
    includePsPlus: boolean,
  ): Promise<Snapshot> {
    return this.snapshots.getOrLoad(
      `${minDiscount}:${includePsPlus}`,
      async () => {
        const [products, prices, metadata, latestCheck] = await Promise.all([
          this.repository.products(minDiscount, includePsPlus),
          this.repository.job('prices'),
          this.repository.job('metadata'),
          this.repository.latestCheck(),
        ]);
        const minima = await this.repository.minima(products.map((p) => p.id));
        return {
          products,
          minima,
          latestCheck,
          availability: ps5Availability({
            jobs: [prices, metadata],
            latestCheck,
            now: Date.now(),
          }),
        };
      },
    );
  }
}

function sourceStatus(snapshot: Snapshot): SourceStatus {
  return {
    ...emptyResponse('', 'collecting').sources,
    playstation: !!snapshot.latestCheck,
    metacritic: snapshot.products.some((p) => p.metacritic !== null),
    history: snapshot.minima.length > 0,
  };
}

function emptyResponse(
  generatedAt: string,
  availability: DealsResponse['availability'],
): DealsResponse {
  return {
    platform: 'ps5',
    availability,
    generatedAt,
    checkedAt: null,
    usdToBrl: null,
    sources: {
      cheapshark: false,
      steamBr: false,
      ggdeals: false,
      itad: false,
      playstation: false,
      metacritic: false,
      history: false,
    },
    candidates: 0,
    complete: true,
    deals: [],
  };
}
