import { z } from 'zod';

/** An empty `KEY=` line in .env means "not set". */
const optionalKey = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);
const pages = (fallback: number) => z.coerce.number().int().min(1).max(50).default(fallback);

export const envSchema = z.object({
  PORT: z.coerce.number().int().default(3000),
  ITAD_API_KEY: optionalKey,
  GGDEALS_API_KEY: optionalKey,
  CHEAPSHARK_METACRITIC_PAGES: pages(8),
  CHEAPSHARK_TOP_PAGES: pages(6),
  CHEAPSHARK_STEAM_PAGES: pages(3),
  HIDDEN_GAMES_FILE: z.string().default('data/hidden-games.json'),
});

export type Env = z.infer<typeof envSchema>;
