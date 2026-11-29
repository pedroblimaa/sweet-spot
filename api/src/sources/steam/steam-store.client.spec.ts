import { describe, expect, it } from 'vitest';
import { toGenres } from './steam-store.client.js';

describe('toGenres', () => {
  it('keeps the first three genre names in order', () => {
    const entry = {
      success: true,
      data: { genres: ['Ação', 'Indie', 'RPG', 'Estratégia'].map((description) => ({ description })) },
    };
    expect(toGenres(entry)).toEqual(['Ação', 'Indie', 'RPG']);
  });

  it('returns nothing for unknown apps or apps without genres', () => {
    expect(toGenres(undefined)).toEqual([]);
    expect(toGenres({ success: false })).toEqual([]);
    expect(toGenres({ success: true, data: [] })).toEqual([]);
  });
});
