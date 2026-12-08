import { z } from 'zod';
import { STORE_KEYS, defaultStoreKeys } from '../stores/store-catalog.js';

const PS5_STORE = 'playstation';
const storeKey = z.enum([...STORE_KEYS, PS5_STORE] as [string, ...string[]]);

/** Query of GET /api/deals; its defaults are the page's first view. */
export const dealsQuery = z
  .object({
    platform: z.enum(['pc', 'ps5']).default('pc'),
    /** Only meaningful on PS5; PC ignores it. */
    includePsPlus: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    minScore: z.coerce.number().int().min(0).max(100).default(80),
    minDiscount: z.coerce.number().int().min(0).max(100).default(40),
    stores: z
      .string()
      .optional()
      .transform((value) =>
        value ? value.split(',').filter(Boolean) : undefined,
      )
      .pipe(z.array(storeKey).min(1).optional()),
    limit: z.coerce.number().int().min(1).max(300).default(100),
  })
  .superRefine((query, context) => {
    // Each platform has its own store catalog; a store of the other one is a client error.
    const wrongStore = query.stores?.find(
      (store) => (store === PS5_STORE) !== (query.platform === 'ps5'),
    );
    if (wrongStore)
      context.addIssue({
        code: 'custom',
        path: ['stores'],
        message: `Store ${wrongStore} is not sold on ${query.platform}`,
      });
  })
  .transform((query) => ({
    ...query,
    stores:
      query.stores ??
      (query.platform === 'ps5' ? [PS5_STORE] : defaultStoreKeys()),
  }));

export type DealsQuery = z.infer<typeof dealsQuery>;
