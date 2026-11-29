import { z } from 'zod';
import { STORE_KEYS, defaultStoreKeys } from '../stores/store-catalog.js';

/** Query of GET /api/deals; its defaults are the page's first view. */
export const dealsQuery = z.object({
  minScore: z.coerce.number().int().min(0).max(100).default(80),
  minDiscount: z.coerce.number().int().min(0).max(100).default(40),
  stores: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(',').filter(Boolean) : defaultStoreKeys()))
    .pipe(z.array(z.enum(STORE_KEYS)).min(1)),
  limit: z.coerce.number().int().min(1).max(300).default(100),
});

export type DealsQuery = z.infer<typeof dealsQuery>;
