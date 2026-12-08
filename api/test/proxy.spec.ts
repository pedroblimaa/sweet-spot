import { vi } from 'vitest';
import proxy from '../../proxy';

const SECRET = 'cron-secret-for-proxy-test-0123456789';
const call = (path: string, authorization?: string) =>
  proxy(
    new Request(`https://deals.example${path}`, {
      headers: authorization ? { authorization } : {},
    }),
  );
const basic = (user: string, password: string) =>
  `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
/** next() answers 200 with a header telling Vercel to continue to the app. */
const passed = (response: Response) =>
  response.status === 200 && response.headers.has('x-middleware-next');

afterEach(() => vi.unstubAllEnvs());

describe('proxy', () => {
  beforeEach(() => {
    vi.stubEnv('SITE_USER', 'owner');
    vi.stubEnv('SITE_PASSWORD', 'pass');
    vi.stubEnv('CRON_SECRET', SECRET);
  });

  it('leaves only the health check public', () => {
    expect(passed(call('/api/health'))).toBe(true);
    expect(call('/api/deals').status).toBe(401);
  });

  it('lets a valid login through and refuses a wrong one', () => {
    expect(passed(call('/api/deals', basic('owner', 'pass')))).toBe(true);
    expect(call('/api/deals', basic('owner', 'nope')).status).toBe(401);
  });

  it('opens the job routes only to the cron secret, not to a site login', () => {
    expect(passed(call('/api/jobs/ps5/prices', `Bearer ${SECRET}`))).toBe(true);
    expect(call('/api/jobs/ps5/prices', basic('owner', 'pass')).status).toBe(
      401,
    );
    expect(call('/api/jobs/ps5/metadata?x=1', 'Bearer wrong').status).toBe(401);
  });

  it('keeps the job routes closed while the secret is too short', () => {
    vi.stubEnv('CRON_SECRET', 'short');
    expect(call('/api/jobs/ps5/prices', 'Bearer short').status).toBe(401);
  });

  it('stays closed when no login is configured', () => {
    vi.stubEnv('SITE_USER', '');
    vi.stubEnv('SITE_PASSWORD', '');
    expect(call('/', basic('owner', 'pass')).status).toBe(503);
  });
});
