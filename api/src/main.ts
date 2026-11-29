/**
 * Vercel entrypoint (vercel.json → services.api). It only loads the
 * self-contained bundle that `npm run build:vercel` writes, because the Vercel
 * Services builder drops node_modules for decorated NestJS files
 * (vercel/vercel#17712). Local runs start from server.ts instead.
 */
require('../vercel/main.cjs');
