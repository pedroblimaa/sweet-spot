import { Injectable, effect, signal } from '@angular/core';

export interface RankingFilters {
  minScore: number;
  minDiscount: number;
  /** Null means "the API's default selection". */
  stores: string[] | null;
}

const STORAGE_KEY = 'game-deals:filters';
const DEFAULTS: RankingFilters = { minScore: 80, minDiscount: 40, stores: null };

/** The user's cut and store choice, remembered between visits. */
@Injectable({ providedIn: 'root' })
export class RankingFiltersStore {
  readonly filters = signal<RankingFilters>(readStored());

  constructor() {
    effect(() => writeStored(this.filters()));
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

function writeStored(filters: RankingFilters): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Storage blocked (private window): filters just won't survive a reload.
  }
}
