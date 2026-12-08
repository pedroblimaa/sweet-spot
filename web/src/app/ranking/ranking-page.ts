import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { DealsResponse, RankedDeal, StoreInfo } from '@contract';
import { STORES_URL, dealsRequest } from '../core/deals-api';
import { HiddenGamesStore, hiddenGamePlatform, type HiddenGame } from '../core/hidden-games.store';
import { RankingFiltersStore } from '../core/ranking-filters';
import { SideDrawer } from '../shared/side-drawer';
import { DealCard } from './deal-card';
import { FilterBar } from './filter-bar';
import { HiddenPanel } from './hidden-panel';
import { SourceList } from './source-list';
import { Tip } from '../shared/tip';

const TOAST_MS = 6000;
/** An incomplete ranking (a slow source still loading on the server) is asked for again after this. */
const REFRESH_MS = 15_000;
const MAX_REFRESHES = 4;
/** More genre chips than this crowd the bar; rarer genres get none. */
const MAX_GENRE_CHIPS = 8;
interface Toast {
  text: string;
  undo?: () => void;
}

/** Lowercase, no accents, so "acao" finds "Ação". */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

@Component({
  selector: 'app-ranking-page',
  imports: [DatePipe, DealCard, FilterBar, HiddenPanel, SideDrawer, SourceList, Tip],
  templateUrl: './ranking-page.html',
  styleUrl: './ranking-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'focusSearch($event)' },
})
export class RankingPage {
  protected readonly filters = inject(RankingFiltersStore);
  protected readonly hidden = inject(HiddenGamesStore);

  protected readonly deals = httpResource<DealsResponse>(() =>
    dealsRequest(this.filters.filters()),
  );
  private readonly stores = httpResource<StoreInfo[]>(() => ({
    url: STORES_URL,
    params: { platform: this.filters.filters().platform },
  }));
  protected readonly hiddenGames = computed(() =>
    this.hidden
      .games()
      .filter((game) => hiddenGamePlatform(game) === this.filters.filters().platform),
  );
  /** value() throws while a resource is in error (the API restarting, say), so read through hasValue(). */
  protected readonly storeList = computed(() =>
    this.stores.hasValue() ? this.stores.value() : [],
  );

  /** Keeps the last ranking on screen while a new filter loads or a refresh fails. */
  protected readonly ranking = linkedSignal<DealsResponse | undefined, DealsResponse | undefined>({
    source: () => (this.deals.hasValue() ? this.deals.value() : undefined),
    computation: (next, previous) => {
      const platform = this.filters.filters().platform;
      const candidate = next ?? previous?.value;
      return candidate?.platform === platform ? candidate : undefined;
    },
  });
  protected readonly visibleDeals = computed(() => {
    const hiddenIds = this.hidden.ids();
    return (this.ranking()?.deals ?? []).filter((deal) => !hiddenIds.has(deal.id));
  });
  /** Rank shown on each card: position among the games not hidden, before search and genre. */
  protected readonly positions = computed(
    () => new Map(this.visibleDeals().map((deal, i) => [deal.id, i + 1])),
  );

  protected readonly search = signal('');
  private readonly pickedGenre = signal<string | null>(null);
  /** The most common genres in the current list, most common first. */
  protected readonly genres = computed(() => {
    const counts = new Map<string, number>();
    for (const deal of this.visibleDeals()) {
      for (const genre of deal.genres) counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
    return [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .slice(0, MAX_GENRE_CHIPS)
      .map(([genre]) => genre);
  });
  /** A picked genre that left the list (new filters) stops filtering. */
  protected readonly genre = computed(() => {
    const picked = this.pickedGenre();
    return picked && this.genres().includes(picked) ? picked : null;
  });
  protected readonly shownDeals = computed(() => {
    const query = fold(this.search());
    const genre = this.genre();
    return this.visibleDeals().filter(
      (deal) =>
        (!query || fold(deal.title).includes(query)) && (!genre || deal.genres.includes(genre)),
    );
  });

  protected readonly updatedTip = computed(() => {
    const data = this.ranking();
    if (!data) return '';
    const time = new Date(data.checkedAt ?? data.generatedAt).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `Atualizado às ${time}\nRanking feito com ${data.candidates} jogos com nota suficiente`;
  });

  protected readonly filtersOpen = signal(false);
  protected readonly hiddenOpen = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /** True while re-asking for an incomplete ranking; the list stays fully visible meanwhile. */
  protected readonly refreshing = signal(false);
  private refreshes = 0;

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // New filters start a fresh round of refreshes.
    effect(() => {
      this.filters.filters();
      this.refreshes = 0;
    });
    effect(() => {
      if (!this.deals.hasValue()) return;
      const complete = this.deals.value().complete;
      this.refreshing.set(false);
      clearTimeout(timer);
      if (complete || this.refreshes >= MAX_REFRESHES) return;
      timer = setTimeout(() => {
        this.refreshes++;
        this.refreshing.set(true);
        this.deals.reload();
      }, REFRESH_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  /** "/" jumps to the search box, as on most stores, unless the user is already typing. */
  protected focusSearch(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (
      event.key !== '/' ||
      event.ctrlKey ||
      event.metaKey ||
      target.closest('input, textarea, [contenteditable]')
    )
      return;
    event.preventDefault();
    document.getElementById('search')?.focus();
  }

  protected pickGenre(genre: string | null): void {
    this.pickedGenre.set(genre);
  }

  protected clearSearch(): void {
    this.search.set('');
    this.pickedGenre.set(null);
  }

  protected hide(deal: RankedDeal): void {
    this.hidden.hide(deal.id, deal.title);
    this.showToast({ text: `${deal.title} saiu do ranking.`, undo: () => this.restore(deal) });
  }

  protected restore(game: Pick<HiddenGame, 'id' | 'title'>): void {
    this.hidden.unhide(game.id);
    this.showToast({ text: `${game.title} voltou para o ranking.` });
  }

  private showToast(toast: Toast): void {
    clearTimeout(this.toastTimer);
    this.toast.set(toast);
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }
}
