import { Injectable, Logger } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import { fetchJson } from '../../common/http/fetch-json.js';

export interface UsdToBrl {
  rate: number;
  date: string;
}

interface FrankfurterResponse {
  date: string;
  rates: { BRL?: number };
}

/** Daily USD→BRL reference rate from Frankfurter (ECB data, free, no key). */
@Injectable()
export class ExchangeRateClient {
  private readonly logger = new Logger(ExchangeRateClient.name);
  private readonly cache = new TtlCache<UsdToBrl>(6 * HOUR);

  /** Null when the rate service is down; prices then show in USD only. */
  async usdToBrl(): Promise<UsdToBrl | null> {
    try {
      return await this.cache.getOrLoad('USD-BRL', async () => {
        const response = await fetchJson<FrankfurterResponse>('https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL');
        if (!response.rates.BRL) throw new Error('BRL rate missing');
        return { rate: response.rates.BRL, date: response.date };
      });
    } catch (error) {
      this.logger.warn(`Exchange rate unavailable: ${(error as Error).message}`);
      return null;
    }
  }
}
