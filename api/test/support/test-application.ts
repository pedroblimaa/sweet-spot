import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { createClient } from '@libsql/client';
import { AppModule } from '../../src/app.module.js';
import { TURSO_CLIENT } from '../../src/persistence/turso.provider.js';
import { Ps5Repository } from '../../src/ps5/persistence/ps5.repository.js';
import { envSchema } from '../../src/config/env.js';
import { CheapsharkClient } from '../../src/sources/cheapshark/cheapshark.client.js';
import { SteamStoreClient } from '../../src/sources/steam/steam-store.client.js';
import { ItadClient } from '../../src/sources/itad/itad.client.js';
import { GgDealsClient } from '../../src/sources/ggdeals/ggdeals.client.js';
import { ExchangeRateClient } from '../../src/sources/exchange/exchange-rate.client.js';
import { PlaystationClient } from '../../src/sources/playstation/playstation.client.js';
import { MetacriticClient } from '../../src/sources/metacritic/metacritic.client.js';
import { PspricesClient } from '../../src/sources/psprices/psprices.client.js';
import { psProduct } from './ps5-fixtures.js';

/** Long enough for the job routes; only used against the in-memory test app. */
export const TEST_CRON_SECRET = 'e2e-only-test-secret-0123456789abcdef';

/**
 * The real AppModule wiring, Nest HTTP stack and SQLite; only external
 * services and the environment are replaced.
 */
export async function createTestApplication(
  options: { configured?: boolean; cronSecret?: string } = {},
) {
  const db = createClient({ url: 'file::memory:' });
  const client = options.configured === false ? null : db;
  const seed = new Ps5Repository(client);
  if (seed.configured) {
    await seed.migrate();
    await seed.saveProduct(psProduct(), new Date().toISOString());
    await seed.markMetadata(psProduct().id, 87, null, new Date().toISOString());
  }
  const cheapshark = {
    candidatePool: async () => [
      {
        title: 'PC Test Game',
        dealID: 'test-deal',
        storeID: '1',
        gameID: '100',
        salePrice: '10',
        normalPrice: '40',
        savings: '75',
        metacriticScore: '90',
        steamRatingText: 'Very Positive',
        steamRatingPercent: '95',
        steamRatingCount: '10000',
        steamAppID: '100',
        releaseDate: 1609459200,
        thumb: 'https://example.com/pc.jpg',
      },
    ],
    dealUrl: () => 'https://www.cheapshark.com/redirect?dealID=test-deal',
    historicalLows: async () => ({
      values: new Map([['100', 8]]),
      complete: true,
    }),
  } as unknown as CheapsharkClient;
  const steam = {
    brazilPrices: async () =>
      new Map([
        ['100', { finalBrl: 30, initialBrl: 120, discountPercent: 75 }],
      ]),
    genres: async () => ({
      values: new Map([['100', ['Ação']]]),
      complete: true,
    }),
  } as unknown as SteamStoreClient;
  const itad = {
    enabled: false,
    brazilPrices: async () => new Map(),
  } as unknown as ItadClient;
  const ggdeals = {
    enabled: false,
    keyshopPrices: async () => new Map(),
  } as unknown as GgDealsClient;
  const exchange = {
    usdToBrl: async () => ({ rate: 5, date: '2026-12-01' }),
  } as ExchangeRateClient;
  const store = {
    catalogPage: async () => ({
      concepts: [{ id: '235227', priority: 1 }],
      last: true,
    }),
    products: async () => [psProduct()],
  } as unknown as PlaystationClient;
  const critics = {
    score: async () => ({
      score: 87,
      url: 'https://www.metacritic.com/game/ghost-of-tsushima-directors-cut/',
    }),
  } as unknown as MetacriticClient;
  const history = { minimum: async () => null } as unknown as PspricesClient;
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TURSO_CLIENT)
    .useValue(client)
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        ...envSchema.parse({}),
        CRON_SECRET: options.cronSecret ?? TEST_CRON_SECRET,
      }),
    )
    .overrideProvider(CheapsharkClient)
    .useValue(cheapshark)
    .overrideProvider(SteamStoreClient)
    .useValue(steam)
    .overrideProvider(ItadClient)
    .useValue(itad)
    .overrideProvider(GgDealsClient)
    .useValue(ggdeals)
    .overrideProvider(ExchangeRateClient)
    .useValue(exchange)
    .overrideProvider(PlaystationClient)
    .useValue(store)
    .overrideProvider(MetacriticClient)
    .useValue(critics)
    .overrideProvider(PspricesClient)
    .useValue(history)
    .compile();
  const app = module.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  await app.init();
  return {
    app,
    repository: module.get(Ps5Repository),
    db,
    store,
    close: async () => {
      await app.close();
      db.close();
    },
  };
}
