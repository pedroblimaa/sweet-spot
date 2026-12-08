import { vi } from 'vitest';
import { UpstreamError, createLimiter, fetchText } from './fetch-json.js';

describe('createLimiter', () => {
  it('never runs more tasks at once than allowed', async () => {
    const limit = createLimiter(2);
    let running = 0;
    let peak = 0;
    const task = () =>
      limit(async () => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
      });

    await Promise.all(Array.from({ length: 6 }, task));
    expect(peak).toBe(2);
  });
});

describe('fetchText', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (url: string, status = 200) => {
    const response = new Response('<html></html>', { status });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };

  it('reads a page served by the requested host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer('https://psprices.com/region-br/game/1/x/')),
    );
    await expect(
      fetchText('https://psprices.com/region-br/game/1/x'),
    ).resolves.toBe('<html></html>');
  });

  it('refuses a redirect to another host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer('https://elsewhere.example/page')),
    );
    await expect(
      fetchText('https://psprices.com/region-br/game/1/x'),
    ).rejects.toThrow('redirected away from psprices.com');
  });

  it('reports the status without the query string', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer('https://a.example/p', 404)),
    );
    const error = await fetchText('https://a.example/p?key=secret').catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error).toMatchObject({
      status: 404,
      message: 'Upstream 404 for a.example/p',
    });
  });
});
