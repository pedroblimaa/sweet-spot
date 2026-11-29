const USER_AGENT = 'game-deals-ranking/0.1 (personal hobby project)';
const TIMEOUT_MS = 12_000;
const RATE_LIMIT_WAIT_MS = 2_000;

export interface FetchJsonOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
}

/** JSON request with a descriptive User-Agent, a timeout and one retry on HTTP 429. */
export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const response = await send(url, options);
  if (response.status !== 429) return parse<T>(url, response);

  const retryAfterSeconds = Number(response.headers.get('retry-after'));
  await sleep(retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : RATE_LIMIT_WAIT_MS);
  return parse<T>(url, await send(url, options));
}

function send(url: string, { method = 'GET', body }: FetchJsonOptions): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function parse<T>(url: string, response: Response): Promise<T> {
  if (!response.ok) {
    const { host, pathname } = new URL(url);
    throw new Error(`Upstream ${response.status} for ${host}${pathname}`);
  }
  return (await response.json()) as T;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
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
    if (active >= concurrency) await new Promise<void>((resolve) => queue.push(resolve));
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
