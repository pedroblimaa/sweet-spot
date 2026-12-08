import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { envSchema } from '../config/env.js';
import { assertMetacriticUrl } from '../sources/metacritic/metacritic.client.js';
import { assertPspricesUrl } from '../sources/psprices/psprices.client.js';
import { Ps5Repository } from './persistence/ps5.repository.js';
import { Ps5Module } from './ps5.module.js';
import { Ps5SyncService } from './ps5-sync.service.js';

/** Only the PS5 module: the CLI never boots the PC ranking or its warm-up. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (raw) => envSchema.parse(raw),
    }),
    Ps5Module,
  ],
})
class Ps5CliModule {}

/** Same checks the clients run before fetching, so a bad mapping fails here instead of every day. */
const checkedUrl = (assert: (url: string) => void) =>
  z.url().refine(
    (url) => {
      try {
        assert(url);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'URL is not an accepted page for this source' },
  );

const mappings = z.array(
  z.object({
    productId: z.string().regex(/^[A-Z0-9_-]+$/),
    metacriticUrl: checkedUrl(assertMetacriticUrl).optional(),
    historyUrl: checkedUrl(assertPspricesUrl).optional(),
  }),
);

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(Ps5CliModule, {
    logger: ['error', 'warn'],
  });
  try {
    const repository = app.get(Ps5Repository);
    if (!repository.configured)
      throw new Error(
        'Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in api/.env',
      );
    const [command, file] = process.argv.slice(2);
    if (command === 'migrate') await repository.migrate();
    else if (command === 'prices' || command === 'metadata')
      console.log(JSON.stringify(await app.get(Ps5SyncService).run(command)));
    else if (command === 'map' && file) {
      await repository.migrate();
      for (const mapping of mappings.parse(
        JSON.parse(await readFile(file, 'utf8')),
      ))
        await repository.setMapping(mapping);
    } else
      throw new Error('Usage: ps5 <migrate|prices|metadata|map mappings.json>');
  } finally {
    await app.close();
  }
}
void main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
