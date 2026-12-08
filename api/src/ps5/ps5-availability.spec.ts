import { STALE_AFTER_MS, ps5Availability } from './ps5-availability.js';

const now = Date.parse('2026-12-07T12:00:00Z');
const ok = { cursor: 0, lastSuccess: null, error: null };

describe('ps5Availability', () => {
  it('is collecting until the first price is saved', () => {
    expect(ps5Availability({ jobs: [ok], latestCheck: null, now })).toBe(
      'collecting',
    );
  });

  it('is ready while the latest collection is recent', () => {
    const latestCheck = new Date(now - STALE_AFTER_MS + 60_000).toISOString();
    expect(ps5Availability({ jobs: [ok, ok], latestCheck, now })).toBe('ready');
  });

  it('turns stale when nothing was collected for two days', () => {
    const latestCheck = new Date(now - STALE_AFTER_MS - 60_000).toISOString();
    expect(ps5Availability({ jobs: [ok], latestCheck, now })).toBe('stale');
  });

  it('turns stale when a job failed as a whole', () => {
    const latestCheck = new Date(now).toISOString();
    expect(
      ps5Availability({
        jobs: [ok, { ...ok, error: 'database unavailable' }],
        latestCheck,
        now,
      }),
    ).toBe('stale');
  });
});
