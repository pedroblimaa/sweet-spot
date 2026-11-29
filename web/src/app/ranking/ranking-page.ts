import { CurrencyPipe, DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import type { DealsResponse, RankedDeal, StoreInfo } from '@contract';
import { STORES_URL, dealsRequest } from '../core/deals-api';
import { HiddenGamesStore, type HiddenGame } from '../core/hidden-games.store';
import { RankingFiltersStore } from '../core/ranking-filters';
import { DealCard } from './deal-card';
import { FilterBar } from './filter-bar';
import { HiddenPanel } from './hidden-panel';

const TOAST_MS = 6000;

interface Toast {
  text: string;
  undo?: () => void;
}

@Component({
  selector: 'app-ranking-page',
  imports: [CurrencyPipe, DatePipe, DealCard, FilterBar, HiddenPanel],
  templateUrl: './ranking-page.html',
  styleUrl: './ranking-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RankingPage {
  protected readonly filters = inject(RankingFiltersStore);
  protected readonly hidden = inject(HiddenGamesStore);

  protected readonly deals = httpResource<DealsResponse>(() => dealsRequest(this.filters.filters()));
  private readonly stores = httpResource<StoreInfo[]>(() => STORES_URL);
  /** value() throws while a resource is in error (the API restarting, say), so read through hasValue(). */
  protected readonly storeList = computed(() => (this.stores.hasValue() ? this.stores.value() : []));

  /** Keeps the last ranking on screen while a new filter loads or a refresh fails. */
  protected readonly ranking = linkedSignal<DealsResponse | undefined, DealsResponse | undefined>({
    source: () => (this.deals.hasValue() ? this.deals.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });
  protected readonly visibleDeals = computed(() => {
    const hiddenIds = this.hidden.ids();
    return (this.ranking()?.deals ?? []).filter((deal) => !hiddenIds.has(deal.id));
  });

  protected readonly panelOpen = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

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
