import { Injectable, computed, effect, signal } from '@angular/core';
import type { Platform } from '@contract';

export interface RankingFilters {
  platform: Platform;
  includePsPlus: boolean;
  minScore: number;
  minDiscount: number;
  stores: string[] | null;
}
export type ViewMode = 'cards' | 'list';
const STORAGE_KEY = 'game-deals:filters';
const VIEW_KEY = 'game-deals:view';
const defaults = (platform: Platform): RankingFilters => ({
  platform,
  includePsPlus: false,
  minScore: 80,
  minDiscount: 40,
  stores: null,
});
interface StoredFilters {
  platform: Platform;
  pc: RankingFilters;
  ps5: RankingFilters;
}

@Injectable({ providedIn: 'root' })
export class RankingFiltersStore {
  private readonly state = signal<StoredFilters>(readStored());
  readonly filters = computed(() => this.state()[this.state().platform]);
  readonly view = signal<ViewMode>(readView());
  /** True when the current platform's filters differ from its defaults (enables "Limpar"). */
  readonly changed = computed(() => {
    const current = this.filters();
    const initial = defaults(current.platform);
    return (
      current.minScore !== initial.minScore ||
      current.minDiscount !== initial.minDiscount ||
      current.stores !== initial.stores ||
      current.includePsPlus !== initial.includePsPlus
    );
  });
  constructor() {
    effect(() => writeStored(STORAGE_KEY, this.state()));
    effect(() => writeStored(VIEW_KEY, this.view()));
  }
  update(patch: Partial<RankingFilters>): void {
    this.state.update((current) => {
      const platform = patch.platform ?? current.platform;
      return { ...current, platform, [platform]: { ...current[platform], ...patch, platform } };
    });
  }
  reset(): void {
    const platform = this.state().platform;
    this.state.update((s) => ({ ...s, [platform]: defaults(platform) }));
  }
}
function readStored(): StoredFilters {
  const initial: StoredFilters = { platform: 'pc', pc: defaults('pc'), ps5: defaults('ps5') };
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!stored || typeof stored !== 'object') return initial;
    return {
      platform: stored.platform === 'ps5' ? 'ps5' : 'pc',
      pc: sanitize(stored.pc ?? stored, 'pc'),
      ps5: sanitize(stored.ps5, 'ps5'),
    };
  } catch {
    return initial;
  }
}
/** Stored filters are untrusted: each invalid field falls back to its default. */
function sanitize(value: unknown, platform: Platform): RankingFilters {
  const initial = defaults(platform);
  if (!value || typeof value !== 'object') return initial;
  const v = value as Partial<RankingFilters>;
  return {
    ...initial,
    minScore: isPercent(v.minScore) ? v.minScore : initial.minScore,
    minDiscount: isPercent(v.minDiscount) ? v.minDiscount : initial.minDiscount,
    includePsPlus: platform === 'ps5' && v.includePsPlus === true,
    // PS5 has a single store, so only PC keeps a store selection.
    stores: platform === 'pc' && isStoreList(v.stores) ? v.stores : initial.stores,
  };
}
function isPercent(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 100;
}
function isStoreList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((s) => typeof s === 'string');
}
function readView(): ViewMode {
  try {
    return localStorage.getItem(VIEW_KEY) === '"list"' ? 'list' : 'cards';
  } catch {
    return 'cards';
  }
}
function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private storage may be unavailable. */
  }
}
