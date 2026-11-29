import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import type { HiddenGame } from '@contract';
import { firstValueFrom } from 'rxjs';

const URL = '/api/hidden';

/**
 * Games marked "não me interessa". The list changes on screen first and the
 * API call follows; a failed call puts the list back.
 */
@Injectable({ providedIn: 'root' })
export class HiddenGamesStore {
  private readonly http = inject(HttpClient);
  private readonly list = signal<HiddenGame[]>([]);

  readonly games = this.list.asReadonly();
  readonly ids = computed(() => new Set(this.list().map((game) => game.id)));

  constructor() {
    firstValueFrom(this.http.get<HiddenGame[]>(URL))
      .then((games) => this.list.set(games))
      .catch(() => undefined); // API down: start empty, the ranking page shows the error
  }

  async hide(id: string, title: string): Promise<void> {
    const optimistic: HiddenGame = { id, title, hiddenAt: new Date().toISOString() };
    this.list.update((games) => [optimistic, ...games]);
    try {
      const saved = await firstValueFrom(this.http.put<HiddenGame>(`${URL}/${id}`, { title }));
      this.list.update((games) => games.map((game) => (game === optimistic ? saved : game)));
    } catch (error) {
      this.list.update((games) => games.filter((game) => game !== optimistic));
      throw error;
    }
  }

  async unhide(id: string): Promise<void> {
    const before = this.list();
    this.list.update((games) => games.filter((game) => game.id !== id));
    try {
      await firstValueFrom(this.http.delete<void>(`${URL}/${id}`));
    } catch (error) {
      this.list.set(before);
      throw error;
    }
  }
}
