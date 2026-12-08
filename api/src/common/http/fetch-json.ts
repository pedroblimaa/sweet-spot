const USER_AGENT = 'game-deals-ranking/0.1 (personal hobby project)';
const TIMEOUT_MS = 12_000;
const RATE_LIMIT_WAIT_MS = 2_000;

export interface FetchOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  headers?: Record<string, string>;
}

/** A non-2xx answer; only host and path are kept, so no query secret reaches the logs. */
export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    const { host, pathname } = new URL(url);
    super(`Upstream ${status} for ${host}${pathname}`);
  }
}

/** JSON request with a descriptive User-Agent, a timeout and one retry on HTTP 429. */
export async function fetchJson<T>(
  url: string,
  options: FetchOptions = {},
): Promise<T> {
  return (await request(url, options)).json() as Promise<T>;
}

/**
 * Public HTML sources share the same transport policy as JSON APIs. Their
 * URLs are checked per source, so a redirect may not leave the checked host.
 */
export async function fetchText(
  url: string,
  options: FetchOptions = {},
): Promise<string> {
  const response = await request(url, options);
  if (new URL(response.url || url).host !== new URL(url).host)
    throw new Error(`Upstream redirected away from ${new URL(url).host}`);
  return response.text();
}

async function request(url: string, options: FetchOptions): Promise<Response> {
  const response = await send(url, options);
  if (response.status !== 429) return parse(url, response);

  const retryAfterSeconds = Number(response.headers.get('retry-after'));
  await sleep(
    retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : RATE_LIMIT_WAIT_MS,
  );
  return parse(url, await send(url, options));
}

function send(
  url: string,
  { method = 'GET', body, headers }: FetchOptions,
): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function parse(url: string, response: Response): Response {
  if (!response.ok) throw new UpstreamError(response.status, url);
  return response;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    chunks.push(items.slice(i, i + size));
  return chunks;
}

export type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/**
 * Runs at most `concurrency` tasks at once, starting each one at least
 * `spacingMs` after the previous, so parallel work stays polite to a free API.
 */
export function createLimiter(concurrency: number, spacingMs = 0): Limiter {
  let active = 0;
  let nextStart = 0;
  const queue: (() => void)[] = [];

  const release = () => {
    active--;
    queue.shift()?.();
  };

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= concurrency)
      await new Promise<void>((resolve) => queue.push(resolve));
    active++;
    const wait = nextStart - Date.now();
    nextStart = Math.max(nextStart, Date.now()) + spacingMs;
    try {
      if (wait > 0) await sleep(wait);
      return await task();
    } finally {
      release();
    }
  };
}
