import { Injectable, computed, effect, signal } from '@angular/core';

export interface RankingFilters {
  minScore: number;
  minDiscount: number;
  /** Null means "the API's default selection". */
  stores: string[] | null;
}

export type ViewMode = 'cards' | 'list';

const STORAGE_KEY = 'game-deals:filters';
const VIEW_KEY = 'game-deals:view';
const DEFAULTS: RankingFilters = { minScore: 80, minDiscount: 40, stores: null };

/** The user's cut and store choice, remembered between visits. */
@Injectable({ providedIn: 'root' })
export class RankingFiltersStore {
  readonly filters = signal<RankingFilters>(readStored());
  readonly view = signal<ViewMode>(readView());
  /** True when the cut or the store choice differs from the first view. */
  readonly changed = computed(() => {
    const { minScore, minDiscount, stores } = this.filters();
    return minScore !== DEFAULTS.minScore || minDiscount !== DEFAULTS.minDiscount || stores !== null;
  });

  constructor() {
    effect(() => writeStored(STORAGE_KEY, this.filters()));
    effect(() => writeStored(VIEW_KEY, this.view()));
  }

  update(patch: Partial<RankingFilters>): void {
    this.filters.update((current) => ({ ...current, ...patch }));
  }

  reset(): void {
    this.filters.set(DEFAULTS);
  }
}

function readStored(): RankingFilters {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<RankingFilters> | null;
    return { ...DEFAULTS, ...stored };
  } catch {
    return DEFAULTS;
  }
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
    // Storage blocked (private window): choices just won't survive a reload.
  }
}
