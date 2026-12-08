import { z } from 'zod';

/** An empty `KEY=` line in .env means "not set". */
const optionalKey = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);
const pages = (fallback: number) =>
  z.coerce.number().int().min(1).max(50).default(fallback);

export const envSchema = z.object({
  PORT: z.coerce.number().int().default(3000),
  ITAD_API_KEY: optionalKey,
  GGDEALS_API_KEY: optionalKey,
  TURSO_DATABASE_URL: optionalKey,
  TURSO_AUTH_TOKEN: optionalKey,
  CRON_SECRET: optionalKey,
  PS_STORE_QUERY_HASH: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .default(
      '88c0b9a1273c6d320c51cd73e390924e21ae28bf09f01cde8b84b1034b16cd03',
    ),
  CHEAPSHARK_METACRITIC_PAGES: pages(8),
  CHEAPSHARK_TOP_PAGES: pages(6),
  CHEAPSHARK_STEAM_PAGES: pages(3),
});

export type Env = z.infer<typeof envSchema>;
