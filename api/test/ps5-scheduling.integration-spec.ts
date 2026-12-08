import { createClient, type Client } from '@libsql/client';
import { vi } from 'vitest';
import { Ps5Repository } from '../src/ps5/persistence/ps5.repository.js';
import { Ps5SyncService } from '../src/ps5/ps5-sync.service.js';
import type { PlaystationClient } from '../src/sources/playstation/playstation.client.js';
import type { MetacriticClient } from '../src/sources/metacritic/metacritic.client.js';
import type { PspricesClient } from '../src/sources/psprices/psprices.client.js';
import { PS_ID, psProduct } from './support/ps5-fixtures.js';

let db: Client;
let repository: Ps5Repository;
const now = '2026-12-07T09:02:00.000Z';
const yesterday = '2026-12-06T09:03:00.000Z';

beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
  db = createClient({ url: 'file::memory:' });
  repository = new Ps5Repository(db);
  await repository.migrate();
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

describe('daily PS5 collection scheduling', () => {
  it("refreshes yesterday's prices even when today's run is one minute earlier", async () => {
    await repository.queueConcepts([{ id: '235227', priority: 1 }]);
    await repository.saveProduct(psProduct(), yesterday);
    await repository.markConceptCollected('235227', [PS_ID], yesterday);

    expect(await repository.pendingConcepts(2)).toEqual(['235227']);
    await repository.markConceptCollected('235227', [PS_ID], now);
    expect(await repository.pendingConcepts(2)).toEqual([]);
  });

  it('refreshes critic scores weekly, and only for discounted products', async () => {
    const eightDaysAgo = '2026-11-29T09:00:00.000Z';
    await repository.saveProduct(psProduct(), yesterday);
    await repository.saveProduct(
      psProduct({
        id: 'FULL-PRICE',
        prices: [{ ...psProduct().prices[0], cents: 34990, discount: 0 }],
      }),
      yesterday,
    );
    expect((await repository.metadataBatch(5)).map((p) => p.id)).toEqual([
      PS_ID,
    ]);
    await repository.markMetadata(PS_ID, 87, null, yesterday);
    expect(await repository.metadataBatch(5)).toEqual([]);
    await repository.markMetadata(PS_ID, 87, null, eightDaysAgo);
    expect((await repository.metadataBatch(5)).map((p) => p.id)).toEqual([
      PS_ID,
    ]);
  });

  it('refreshes discounted games first while keeping room for discovery', async () => {
    await repository.queueConcepts([
      { id: 'new', priority: 0 },
      { id: 'old-sale', priority: 1 },
      { id: 'older-normal', priority: 0 },
    ]);
    await repository.markConceptCollected(
      'old-sale',
      [],
      '2026-12-06T09:01:00.000Z',
    );
    await repository.markConceptCollected(
      'older-normal',
      [],
      '2026-12-01T09:00:00.000Z',
    );

    expect(await repository.pendingConcepts(2)).toEqual(['new', 'old-sale']);
    await repository.markConceptCollected('new', [], now);
    await repository.markConceptCollected('old-sale', [], now);
    expect(await repository.pendingConcepts(2)).toEqual(['older-normal']);
  });

  it('continues refreshing known prices when catalog discovery fails', async () => {
    await repository.queueConcepts([{ id: '235227', priority: 1 }]);
    await repository.saveProduct(psProduct(), yesterday);
    await repository.markConceptCollected('235227', [PS_ID], yesterday);
    const updated = psProduct({
      prices: [
        {
          kind: 'regular',
          cents: 12000,
          regularCents: 34990,
          discount: 66,
          endsAt: null,
        },
      ],
    });
    const store = {
      catalogPage: vi.fn().mockRejectedValue(new Error('catalog unavailable')),
      products: vi.fn().mockResolvedValue([updated]),
    };
    const sync = new Ps5SyncService(
      repository,
      store as unknown as PlaystationClient,
      {} as MetacriticClient,
      {} as PspricesClient,
    );

    expect(await sync.run('prices', 60000)).toMatchObject({
      processed: 1,
      failures: 1,
      complete: false,
    });
    expect(store.products).toHaveBeenCalledWith('235227');
    expect((await repository.products())[0].prices[0].cents).toBe(12000);
  });
});
