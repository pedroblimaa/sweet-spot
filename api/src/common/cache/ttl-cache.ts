import { chunk } from '../http/fetch-json.js';

interface Entry<V> {
  value: Promise<V>;
  expiresAt: number;
}

export interface TtlCacheOptions {
  /** Hand back the expired value at once and refresh it in the background. */
  serveStale?: boolean;
}

/** Expired entries are swept once this many writes have happened since the last sweep. */
const SWEEP_EVERY_WRITES = 500;

/**
 * In-memory cache of promises, so callers asking for a key that is still
 * loading share the same upstream call. Failed loads are dropped, never cached.
 */
export class TtlCache<V> {
  private readonly entries = new Map<string, Entry<V>>();
  private readonly refreshing = new Set<string>();
  private writes = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly options: TtlCacheOptions = {},
  ) {}

  getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > Date.now()) return entry.value;
    if (entry && this.options.serveStale) {
      this.refreshInBackground(key, load);
      return entry.value;
    }
    return this.store(key, load());
  }

  /**
   * Looks up many keys at once. Keys with no fresh entry are fetched in
   * batches of `batchSize`; a key the batch does not return is cached as
   * absent. Absent keys are left out of the result.
   */
  async getMany(
    keys: readonly string[],
    batchSize: number,
    loadBatch: (keys: string[]) => Promise<Map<string, V>>,
  ): Promise<Map<string, NonNullable<V>>> {
    const now = Date.now();
    const missing = [...new Set(keys)].filter(
      (key) => !((this.entries.get(key)?.expiresAt ?? 0) > now),
    );

    for (const batchKeys of chunk(missing, batchSize)) {
      const batch = loadBatch(batchKeys);
      for (const key of batchKeys) {
        void this.store(
          key,
          batch.then((found) => found.get(key) ?? (null as V)),
        );
      }
    }

    const values = await Promise.all(
      keys.map((key) => this.entries.get(key)!.value),
    );
    const result = new Map<string, NonNullable<V>>();
    keys.forEach((key, i) => {
      if (values[i] !== null && values[i] !== undefined)
        result.set(key, values[i]);
    });
    return result;
  }

  private store(key: string, value: Promise<V>): Promise<V> {
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    value.catch(() => {
      if (this.entries.get(key)?.value === value) this.entries.delete(key);
    });
    if (++this.writes >= SWEEP_EVERY_WRITES) this.sweep();
    return value;
  }

  private refreshInBackground(key: string, load: () => Promise<V>): void {
    if (this.refreshing.has(key)) return;
    this.refreshing.add(key);
    load()
      .then((value) =>
        this.entries.set(key, {
          value: Promise.resolve(value),
          expiresAt: Date.now() + this.ttlMs,
        }),
      )
      .catch(() => undefined) // keep serving the stale value; the next call retries
      .finally(() => this.refreshing.delete(key));
  }

  private sweep(): void {
    this.writes = 0;
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
  }
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
