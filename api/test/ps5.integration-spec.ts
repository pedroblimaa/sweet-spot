import { createClient, type Client } from '@libsql/client';
import { Ps5Repository } from '../src/ps5/persistence/ps5.repository.js';
import { Ps5SyncService } from '../src/ps5/ps5-sync.service.js';
import { Ps5DealsService } from '../src/ps5/ps5-deals.service.js';
import type { PlaystationClient } from '../src/sources/playstation/playstation.client.js';
import type { MetacriticClient } from '../src/sources/metacritic/metacritic.client.js';
import type { PspricesClient } from '../src/sources/psprices/psprices.client.js';
import { dealsQuery } from '../src/deals/deals.query.js';
import { psProduct, PS_ID } from './support/ps5-fixtures.js';
import { vi } from 'vitest';
import { ConceptGoneError } from '../src/sources/playstation/playstation.parser.js';
import { CONCEPT_FAILURE_LIMIT } from '../src/ps5/persistence/ps5.repository.js';

let db: Client, repository: Ps5Repository;
beforeEach(async () => {
  db = createClient({ url: 'file::memory:' });
  repository = new Ps5Repository(db);
  await repository.migrate();
});
afterEach(() => db.close());

describe('PS5 persistence on real SQLite', () => {
  it('migrates idempotently and creates indexes used by filters and history', async () => {
    await repository.migrate();
    const filter = await db.execute(
      "EXPLAIN QUERY PLAN SELECT product_id FROM ps5_prices WHERE kind='regular' AND discount>=40",
    );
    expect(JSON.stringify(filter.rows)).toContain('ps5_prices_filter');
    const history =
      await db.execute(`EXPLAIN QUERY PLAN SELECT cents FROM ps5_observations
      WHERE product_id='x' AND kind='regular' AND cents IS NOT NULL ORDER BY cents,observed_at LIMIT 1`);
    expect(JSON.stringify(history.rows)).toContain('ps5_observations_minimum');
  });
  it('records changes once, preserving observation dates and subscription boundaries', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    await repository.saveProduct(psProduct(), '2026-12-02T12:00:00Z');
    expect(
      (await db.execute('SELECT * FROM ps5_observations')).rows,
    ).toHaveLength(2);
    await repository.saveProduct(
      psProduct({
        prices: [
          {
            kind: 'regular',
            cents: 12000,
            regularCents: 34990,
            discount: 66,
            endsAt: null,
          },
        ],
      }),
      '2026-12-03T12:00:00Z',
    );
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({
      cents: 12000,
      observations: 2,
      lowestAt: '2026-12-03T12:00:00Z',
    });
    expect((await repository.products())[0].prices).toHaveLength(1);
  });
  it('imports minima idempotently and uses later own lows when lower', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    const entry = {
      productId: PS_ID,
      kind: 'regular' as const,
      cents: 10000,
      lowestAt: '2022-01-01T12:00:00Z',
      sourceUrl: 'https://psprices.com/example',
    };
    await repository.importMinimum(entry, '2026-12-01T12:00:00Z');
    await repository.importMinimum(entry, '2026-12-02T12:00:00Z');
    expect(
      (await db.execute('SELECT * FROM ps5_imported_minima')).rows,
    ).toHaveLength(1);
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ source: 'psprices', cents: 10000 });
    await repository.saveProduct(
      psProduct({
        prices: [
          {
            kind: 'regular',
            cents: 9000,
            regularCents: 34990,
            discount: 74,
            endsAt: null,
          },
        ],
      }),
      '2026-12-03T12:00:00Z',
    );
    expect(
      (await repository.minima()).find((m) => m.kind === 'regular'),
    ).toMatchObject({ source: 'observed', cents: 9000 });
  });
  it('prevents concurrent collectors and permits takeover after a lease expires', async () => {
    expect(await repository.lock('prices', 'a', '2026-12-01T12:00:00Z')).toBe(
      true,
    );
    expect(await repository.lock('prices', 'b', '2026-12-01T12:01:00Z')).toBe(
      false,
    );
    expect(await repository.lock('prices', 'b', '2026-12-01T12:06:00Z')).toBe(
      true,
    );
    await repository.finish('prices', 'a', true, null);
    expect(await repository.lock('prices', 'c', '2026-12-01T12:07:00Z')).toBe(
      false,
    );
  });
  it('filters expired and delisted products without deleting their history', async () => {
    await repository.saveProduct(psProduct(), '2026-12-01T12:00:00Z');
    await repository.retireConcept('235227', '2026-12-02T12:00:00Z');
    expect(await repository.products()).toEqual([]);
    expect(await repository.minima()).toHaveLength(2);
  });
});

describe('collection and ranking integration', () => {
  const store = { catalogPage: vi.fn(), products: vi.fn() };
  const critics = { score: vi.fn() };
  const history = { minimum: vi.fn() };
  const sync = () =>
    new Ps5SyncService(
      repository,
      store as unknown as PlaystationClient,
      critics as unknown as MetacriticClient,
      history as unknown as PspricesClient,
    );
  beforeEach(() => {
    vi.resetAllMocks();
    store.catalogPage.mockResolvedValue({
      concepts: [{ id: '235227', priority: 1 }],
      last: true,
    });
    store.products.mockResolvedValue([psProduct()]);
    critics.score.mockResolvedValue({
      score: 87,
      url: 'https://www.metacritic.com/game/ghost-of-tsushima-directors-cut/',
    });
  });
  it('collects, persists, enriches and serves a ranked response', async () => {
    expect(await sync().run('prices', 60000)).toMatchObject({
      processed: 1,
      failures: 0,
      complete: true,
    });
    expect(await sync().run('metadata', 60000)).toMatchObject({
      processed: 1,
      failures: 0,
      complete: true,
    });
    const response = await new Ps5DealsService(repository).rank(
      dealsQuery.parse({ platform: 'ps5' }),
    );
    expect(response.availability).toBe('ready');
    expect(response.deals[0].quality.metacritic).toBe(87);
    expect(response.deals[0].best.price.amount).toBe(146.95);
    expect(response.deals[0].atHistoricalLow).toBe(false);
  });
  it('keeps the last valid prices, still ready, when one upstream request fails', async () => {
    await sync().run('prices', 60000);
    await sync().run('metadata', 60000);
    store.catalogPage.mockRejectedValue(new Error('upstream unavailable'));
    expect(await sync().run('prices', 60000)).toMatchObject({ failures: 1 });
    const response = await new Ps5DealsService(repository).rank(
      dealsQuery.parse({ platform: 'ps5' }),
    );
    expect(response.availability).toBe('ready');
    expect(response.deals).toHaveLength(1);
  });
  const allowRefresh = () =>
    db.execute(
      "UPDATE ps5_concepts SET attempted_at='2000-01-01T00:00:00.000Z'",
    );
  const rankedCount = async () =>
    (
      await new Ps5DealsService(repository).rank(
        dealsQuery.parse({ platform: 'ps5' }),
      )
    ).deals.length;

  it('retires a concept the store removed, keeping its history', async () => {
    await sync().run('prices', 60000);
    expect(await rankedCount()).toBe(1);
    await allowRefresh();
    store.products.mockRejectedValue(new ConceptGoneError('235227'));
    expect(await sync().run('prices', 60000)).toMatchObject({ failures: 0 });
    expect(await rankedCount()).toBe(0);
    expect(await repository.minima()).not.toEqual([]);
  });

  it('retires a concept only after it keeps failing', async () => {
    await sync().run('prices', 60000);
    store.products.mockRejectedValue(
      new Error('Upstream 503 for store.playstation.com/x'),
    );
    for (let run = 1; run <= CONCEPT_FAILURE_LIMIT; run++) {
      await allowRefresh();
      await sync().run('prices', 60000);
      expect(await rankedCount()).toBe(run < CONCEPT_FAILURE_LIMIT ? 1 : 0);
    }
    store.products.mockResolvedValue([psProduct()]);
    await allowRefresh();
    await sync().run('prices', 60000);
    expect(await rankedCount()).toBe(1);
  });

  it('releases the job lock even when the run log cannot be saved', async () => {
    vi.spyOn(repository, 'recordRun').mockRejectedValue(new Error('disk full'));
    await sync().run('prices', 60000);
    expect(await sync().run('prices', 60000)).toMatchObject({ locked: false });
  });

  it('keeps a known critic score when the same page stops showing it', async () => {
    const url =
      'https://www.metacritic.com/game/ghost-of-tsushima-directors-cut/';
    await sync().run('prices', 60000);
    await sync().run('metadata', 60000);
    await db.execute(
      "UPDATE ps5_products SET metadata_at='2000-01-01T00:00:00.000Z'",
    );
    critics.score.mockResolvedValue({ score: null, url });
    await sync().run('metadata', 60000);
    const [product] = await repository.products();
    expect(product).toMatchObject({ metacritic: 87, metacriticUrl: url });
  });

  it('turns stale when a whole job fails', async () => {
    await sync().run('prices', 60000);
    expect(
      await repository.lock('metadata', 'crashed', new Date().toISOString()),
    ).toBe(true);
    await repository.finish(
      'metadata',
      'crashed',
      false,
      'database unavailable',
    );
    const response = await new Ps5DealsService(repository).rank(
      dealsQuery.parse({ platform: 'ps5' }),
    );
    expect(response.availability).toBe('stale');
    expect(response.deals).toHaveLength(1);
  });
  it('reports missing setup and empty filters distinctly', async () => {
    const unavailable = await new Ps5DealsService(new Ps5Repository(null)).rank(
      dealsQuery.parse({ platform: 'ps5' }),
    );
    expect(unavailable.availability).toBe('not-configured');
    await repository.saveProduct(psProduct(), new Date().toISOString());
    const empty = await new Ps5DealsService(repository).rank(
      dealsQuery.parse({ platform: 'ps5', minDiscount: 99 }),
    );
    expect(empty.availability).toBe('ready');
    expect(empty.deals).toEqual([]);
  });
  it('rejects malformed platform, subscription flag, and store filters', () => {
    expect(dealsQuery.safeParse({ platform: 'ps4' }).success).toBe(false);
    expect(dealsQuery.safeParse({ includePsPlus: 'anything' }).success).toBe(
      false,
    );
    expect(dealsQuery.safeParse({ stores: 'unknown' }).success).toBe(false);
  });
});
