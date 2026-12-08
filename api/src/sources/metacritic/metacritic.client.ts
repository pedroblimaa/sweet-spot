import { Injectable } from '@nestjs/common';
import { HOUR, TtlCache } from '../../common/cache/ttl-cache.js';
import {
  UpstreamError,
  createLimiter,
  fetchText,
} from '../../common/http/fetch-json.js';
import { parseMetacritic, titleKey } from './metacritic.parser.js';

/** Throws unless the address is a Metacritic game page; checked before saving a mapping and before fetching. */
export function assertMetacriticUrl(url: string): void {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'www.metacritic.com' ||
    !/^\/game\/[a-z0-9-]+\/$/.test(parsed.pathname)
  )
    throw new Error('Invalid Metacritic mapping URL');
}

@Injectable()
export class MetacriticClient {
  private readonly cache = new TtlCache<number | null>(24 * HOUR);
  private readonly limit = createLimiter(1, 300);

  /**
   * PS5 critic score. A guessed address must show the same title; a mapped
   * address was confirmed by hand, so its main game is used whatever its name.
   */
  async score(
    title: string,
    mappedUrl?: string | null,
  ): Promise<{ score: number | null; url: string }> {
    const url =
      mappedUrl ??
      `https://www.metacritic.com/game/${titleKey(title)}/?platform=playstation-5`;
    assertMetacriticUrl(url);
    const expectedTitle = mappedUrl ? null : title;
    const score = await this.cache.getOrLoad(
      `${url}:${expectedTitle === null ? '*' : titleKey(expectedTitle)}`,
      () =>
        this.limit(async () => {
          try {
            return parseMetacritic(await fetchText(url), expectedTitle);
          } catch (error) {
            if (error instanceof UpstreamError && error.status === 404)
              return null;
            throw error;
          }
        }),
    );
    return { score, url };
  }
}
