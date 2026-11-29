import { Injectable, Logger } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { createLimiter, fetchJson } from '../../common/http/fetch-json.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import type { KeyshopOffer } from '../../deals/deal.contract.js';

const IDS_PER_REQUEST = 50;

/**
 * Assumed response shape. The GG.deals docs sit behind a bot check, so these
 * field names come from the endpoint description and have not been checked
 * against a live response yet; anything unexpected is skipped, never thrown.
 */
interface GgDealsResponse {
  data?: Record<string, { url?: string; prices?: { currentKeyshops?: string | number | null; currency?: string } } | null>;
}

/**
 * Lowest grey-market key shop price (Instant Gaming, Kinguin and so on) per
 * Steam app. Disabled until GGDEALS_API_KEY is set; the free key is for
 * personal use and requires crediting GG.deals, which the page footer does.
 */
@Injectable()
export class GgDealsClient {
  private readonly logger = new Logger(GgDealsClient.name);
  private readonly apiKey: string | undefined;
  private readonly cache = new TtlCache<KeyshopOffer | null>(3 * HOUR);
  private readonly limit = createLimiter(1);

  constructor(config: ConfigService<Env, true>) {
    this.apiKey = config.get('GGDEALS_API_KEY');
  }

  get enabled(): boolean {
    return this.apiKey !== undefined;
  }

  async keyshopPrices(steamAppIds: readonly string[]): Promise<Map<string, KeyshopOffer>> {
    if (!this.enabled) return new Map();

    return this.cache.getMany(steamAppIds, IDS_PER_REQUEST, async (ids) => {
      const url = `https://api.gg.deals/v1/prices/by-steam-app-id/?ids=${ids.join(',')}&region=br&key=${this.apiKey}`;
      const response = await this.limit(() => fetchJson<GgDealsResponse>(url));
      if (!response.data) this.logger.warn('GG.deals answered without a data field; check the response shape');
      return new Map(
        ids.flatMap((id) => {
          const offer = toKeyshopOffer(response.data?.[id]);
          return offer ? [[id, offer] as const] : [];
        }),
      );
    });
  }
}

function toKeyshopOffer(entry: NonNullable<GgDealsResponse['data']>[string] | undefined): KeyshopOffer | null {
  const amount = Number(entry?.prices?.currentKeyshops);
  const currency = entry?.prices?.currency;
  if (!entry?.url || !(amount > 0) || (currency !== 'BRL' && currency !== 'USD')) return null;
  return { price: { amount, currency }, url: entry.url };
}
