import { TtlCache } from './ttl-cache.js';

describe('TtlCache.getMany', () => {
  it('fetches only missing keys and shares batches already in flight', async () => {
    const cache = new TtlCache<number | null>(60_000);
    const load = vi.fn(async (keys: string[]) => new Map(keys.filter((k) => k !== 'b').map((k) => [k, k.length])));

    const [first, second] = await Promise.all([
      cache.getMany(['a', 'b'], 10, load),
      cache.getMany(['a', 'b', 'ccc'], 10, load),
    ]);

    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0]).toEqual(['ccc']);
    expect([...first]).toEqual([['a', 1]]);
    expect([...second]).toEqual([['a', 1], ['ccc', 3]]);
  });

  it('forgets keys whose batch failed', async () => {
    const cache = new TtlCache<number | null>(60_000);
    await expect(cache.getMany(['a'], 10, () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    await expect(cache.getMany(['a'], 10, async () => new Map([['a', 7]]))).resolves.toEqual(new Map([['a', 7]]));
  });
});

describe('TtlCache.getOrLoad with serveStale', () => {
  it('returns the old value at once and refreshes behind it', async () => {
    vi.useFakeTimers();
    const cache = new TtlCache<string>(1_000, { serveStale: true });
    await cache.getOrLoad('k', async () => 'old');
    vi.advanceTimersByTime(2_000);

    const refresh = vi.fn(async () => 'new');
    await expect(cache.getOrLoad('k', refresh)).resolves.toBe('old');
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    await expect(cache.getOrLoad('k', refresh)).resolves.toBe('new');
    vi.useRealTimers();
  });
});
