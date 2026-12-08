import request from 'supertest';
import { vi } from 'vitest';
import { PS_ID, psProduct } from './support/ps5-fixtures.js';
import { parsePsProducts } from '../src/sources/playstation/playstation.parser.js';
import {
  TEST_CRON_SECRET,
  createTestApplication,
} from './support/test-application.js';

let context: Awaited<ReturnType<typeof createTestApplication>>;
beforeEach(async () => {
  context = await createTestApplication();
});
afterEach(async () => context.close());

describe('PC and PS5 HTTP e2e', () => {
  it('reports missing Turso setup without breaking PC', async () => {
    const unconfigured = await createTestApplication({ configured: false });
    try {
      const result = await request(unconfigured.app.getHttpServer())
        .get('/api/deals?platform=ps5')
        .expect(200);
      expect(result.body.availability).toBe('not-configured');
      const pc = await request(unconfigured.app.getHttpServer())
        .get('/api/deals')
        .expect(200);
      expect(pc.body.deals).toHaveLength(1);
    } finally {
      await unconfigured.close();
    }
  });
  it('defaults to PC and preserves its BRL offer and Steam rating', async () => {
    const response = await request(context.app.getHttpServer())
      .get('/api/deals')
      .expect(200);
    expect(response.body.platform).toBe('pc');
    expect(response.body.deals[0].best.price).toEqual({
      amount: 30,
      currency: 'BRL',
    });
    expect(response.body.deals[0].quality.players.source).toBe('steam');
  });
  it('returns PS5 ranking with separate membership pricing', async () => {
    const normal = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5')
      .expect(200);
    expect(normal.body.deals[0].best.price.amount).toBe(146.95);
    const plus = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5&includePsPlus=true')
      .expect(200);
    expect(plus.body.deals[0].best).toMatchObject({
      subscription: 'ps-plus',
      price: { amount: 99.9 },
    });
  });
  it('validates parameters and isolates the store catalogs', async () => {
    await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps4')
      .expect(400);
    await request(context.app.getHttpServer())
      .get('/api/deals?includePsPlus=oops')
      .expect(400);
    const stores = await request(context.app.getHttpServer())
      .get('/api/stores?platform=ps5')
      .expect(200);
    expect(stores.body.map((s: { key: string }) => s.key)).toEqual([
      'playstation',
    ]);
    const pc = await request(context.app.getHttpServer())
      .get('/api/stores')
      .expect(200);
    expect(pc.body.some((s: { key: string }) => s.key === 'playstation')).toBe(
      false,
    );
  });
  it('protects collectors and disables caching of job responses', async () => {
    await request(context.app.getHttpServer())
      .get('/api/jobs/ps5/prices')
      .expect(401);
    await request(context.app.getHttpServer())
      .get('/api/jobs/ps5/prices')
      .set('Authorization', 'Bearer wrong')
      .expect(401);
    const response = await request(context.app.getHttpServer())
      .get('/api/jobs/ps5/prices')
      .set('Authorization', `Bearer ${TEST_CRON_SECRET}`)
      .expect(200);
    expect(response.body.processed).toBe(1);
    expect(response.headers['cache-control']).toBe('no-store');
  });
  it('updates known games through the collector even when catalog discovery fails', async () => {
    await context.repository.queueConcepts([{ id: '235227', priority: 1 }]);
    await context.repository.markConceptCollected(
      '235227',
      [PS_ID],
      '2026-01-01T12:00:00Z',
    );
    vi.spyOn(context.store, 'catalogPage').mockRejectedValue(
      new Error('catalog unavailable'),
    );
    vi.spyOn(context.store, 'products').mockResolvedValue([
      psProduct({
        prices: [{ ...psProduct().prices[0], cents: 12000, discount: 66 }],
      }),
    ]);

    const job = await request(context.app.getHttpServer())
      .get('/api/jobs/ps5/prices')
      .set('Authorization', `Bearer ${TEST_CRON_SECRET}`)
      .expect(200);
    expect(job.body).toMatchObject({ processed: 1, failures: 1 });
    const ranking = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5')
      .expect(200);
    // A failed catalog page is logged in the run, not shown as stale prices.
    expect(ranking.body.availability).toBe('ready');
    expect(ranking.body.deals[0].best.price.amount).toBe(120);
  });
  it('preserves existing offers when an incomplete Sony page reaches the collector', async () => {
    // An empty SSR page is a transport success but must fail source extraction.
    const html =
      '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"statusCode":200,"conceptId":"235227","batarangs":{}}}}</script>';
    await context.repository.queueConcepts([{ id: '235227', priority: 1 }]);
    vi.spyOn(context.store, 'products').mockImplementation(async () =>
      parsePsProducts(html, '235227'),
    );

    const job = await request(context.app.getHttpServer())
      .get('/api/jobs/ps5/prices')
      .set('Authorization', `Bearer ${TEST_CRON_SECRET}`)
      .expect(200);
    expect(job.body).toMatchObject({ processed: 0, failures: 1 });
    const ranking = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5')
      .expect(200);
    expect(ranking.body.deals[0].best.price.amount).toBe(146.95);
  });
  it('returns an empty result rather than confusing it with collection setup', async () => {
    const result = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5&minDiscount=99')
      .expect(200);
    expect(result.body.availability).toBe('ready');
    expect(result.body.deals).toEqual([]);
  });
  it("rejects a store from the other platform's catalog", async () => {
    await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5&stores=steam')
      .expect(400);
    await request(context.app.getHttpServer())
      .get('/api/deals?stores=playstation')
      .expect(400);
  });
  it('refuses the job routes while CRON_SECRET is too short', async () => {
    const weak = await createTestApplication({ cronSecret: 'short' });
    try {
      await request(weak.app.getHttpServer())
        .get('/api/jobs/ps5/prices')
        .set('Authorization', 'Bearer short')
        .expect(401);
    } finally {
      await weak.close();
    }
  });
  it('lets the CDN cache only rankings built from ready data', async () => {
    const ready = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5')
      .expect(200);
    expect(ready.headers['vercel-cdn-cache-control']).toContain('max-age=900');

    const unconfigured = await createTestApplication({ configured: false });
    try {
      const missing = await request(unconfigured.app.getHttpServer())
        .get('/api/deals?platform=ps5')
        .expect(200);
      expect(missing.headers['vercel-cdn-cache-control']).toBe('no-store');
    } finally {
      await unconfigured.close();
    }

    await context.db.execute('DROP TABLE ps5_prices');
    const broken = await request(context.app.getHttpServer())
      .get('/api/deals?platform=ps5&minDiscount=10')
      .expect(200);
    expect(broken.body).toMatchObject({
      availability: 'stale',
      complete: false,
    });
    expect(broken.headers['vercel-cdn-cache-control']).toBe('no-store');
  });
});
