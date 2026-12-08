import type { Platform } from '@contract';
import { Injectable, computed, effect, signal } from '@angular/core';

/**
 * Platform of a hidden game. Only the id is stored, and PS5 deal ids carry the
 * "ps5:" prefix the API gives them (see ps5DealId in api/src/ps5/ps5-ranking.ts).
 */
export function hiddenGamePlatform(game: Pick<HiddenGame, 'id'>): Platform {
  return game.id.startsWith('ps5:') ? 'ps5' : 'pc';
}

export interface HiddenGame {
  id: string;
  title: string;
  hiddenAt: string;
}

const STORAGE_KEY = 'game-deals:hidden';

/** Games marked "não me interessa", kept in this browser between visits. */
@Injectable({ providedIn: 'root' })
export class HiddenGamesStore {
  private readonly list = signal<HiddenGame[]>(readStored());

  readonly games = this.list.asReadonly();
  readonly ids = computed(() => new Set(this.list().map((game) => game.id)));

  constructor() {
    effect(() => writeStored(this.list()));
  }

  hide(id: string, title: string): void {
    if (this.ids().has(id)) return;
    this.list.update((games) => [{ id, title, hiddenAt: new Date().toISOString() }, ...games]);
  }

  unhide(id: string): void {
    this.list.update((games) => games.filter((game) => game.id !== id));
  }
}

function readStored(): HiddenGame[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? (stored as HiddenGame[]) : [];
  } catch {
    return [];
  }
}

function writeStored(games: HiddenGame[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    // Storage blocked (private window): the list just won't survive a reload.
  }
}
