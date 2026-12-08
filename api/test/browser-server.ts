import { createTestApplication } from './support/test-application.js';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';

async function main() {
  process.env.NODE_ENV = 'test';
  const context = await createTestApplication({
    configured: process.env.E2E_PS5_DISABLED !== 'true',
  });
  (context.app as NestExpressApplication).useStaticAssets(
    resolve(process.cwd(), 'web/dist/web/browser'),
  );
  await context.app.listen(Number(process.env.PORT ?? 3301), '127.0.0.1');
  console.log('E2E fixture API ready');
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.on(signal, () => {
      void context.close().then(() => process.exit());
    });
}
void main();
