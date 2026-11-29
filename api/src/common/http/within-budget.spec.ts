import { describe, expect, it } from 'vitest';
import { collectWithin } from './within-budget.js';
import { sleep } from './fetch-json.js';

const after = <V>(ms: number, entries: [string, V][]): Promise<Map<string, V>> => sleep(ms).then(() => new Map(entries));

describe('collectWithin', () => {
  it('returns everything when all loads finish in time', async () => {
    const result = await collectWithin([after(1, [['a', 1]]), after(2, [['b', 2]])], 200);
    expect(result).toEqual({ values: new Map([['a', 1], ['b', 2]]), complete: true });
  });

  it('leaves out loads still running at the deadline', async () => {
    const result = await collectWithin([after(1, [['a', 1]]), after(500, [['b', 2]])], 50);
    expect(result).toEqual({ values: new Map([['a', 1]]), complete: false });
  });

  it('keeps the loads that worked when one fails', async () => {
    const result = await collectWithin([after(1, [['a', 1]]), Promise.reject(new Error('429'))], 200);
    expect(result).toEqual({ values: new Map([['a', 1]]), complete: false });
  });
});
