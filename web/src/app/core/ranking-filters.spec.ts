import { TestBed } from '@angular/core/testing';
import { RankingFiltersStore } from './ranking-filters';
import { hiddenGamePlatform } from './hidden-games.store';

describe('platform filter persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  it('migrates PC settings and isolates membership and store selections', () => {
    localStorage.setItem(
      'game-deals:filters',
      JSON.stringify({ minScore: 85, minDiscount: 50, stores: ['steam'] }),
    );
    const store = TestBed.inject(RankingFiltersStore);
    expect(store.filters().minScore).toBe(85);
    store.update({ platform: 'ps5' });
    expect(store.filters().stores).toBeNull();
    store.update({ includePsPlus: true });
    store.update({ platform: 'pc' });
    expect(store.filters().stores).toEqual(['steam']);
    expect(store.filters().includePsPlus).toBe(false);
    store.update({ platform: 'ps5' });
    expect(store.filters().includePsPlus).toBe(true);
  });
  it('resets only the active platform and tolerates broken storage', () => {
    localStorage.setItem('game-deals:filters', 'broken');
    const store = TestBed.inject(RankingFiltersStore);
    store.update({ minScore: 90 });
    store.update({ platform: 'ps5' });
    store.update({ includePsPlus: true });
    store.reset();
    expect(store.filters().includePsPlus).toBe(false);
    store.update({ platform: 'pc' });
    expect(store.filters().minScore).toBe(90);
  });
  it('reports changes against the active platform defaults', () => {
    const store = TestBed.inject(RankingFiltersStore);
    expect(store.changed()).toBe(false);
    store.update({ minDiscount: 50 });
    expect(store.changed()).toBe(true);
    store.update({ platform: 'ps5' });
    expect(store.changed()).toBe(false);
    store.update({ includePsPlus: true });
    expect(store.changed()).toBe(true);
  });
  it('replaces invalid stored values with defaults and drops a PS5 store list', () => {
    localStorage.setItem(
      'game-deals:filters',
      JSON.stringify({
        platform: 'ps5',
        pc: { minScore: 150, minDiscount: 'x', stores: [] },
        ps5: { minScore: 70, stores: ['steam'] },
      }),
    );
    const store = TestBed.inject(RankingFiltersStore);
    expect(store.filters()).toMatchObject({ minScore: 70, minDiscount: 40, stores: null });
    store.update({ platform: 'pc' });
    expect(store.filters()).toMatchObject({ minScore: 80, minDiscount: 40, stores: null });
  });
});

describe('hiddenGamePlatform', () => {
  it('tells PS5 games from PC games by their id', () => {
    expect(hiddenGamePlatform({ id: 'ps5:235227' })).toBe('ps5');
    expect(hiddenGamePlatform({ id: '612' })).toBe('pc');
  });
});
