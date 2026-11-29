import { createLimiter } from './fetch-json.js';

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
