import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import type { StoreInfo, StoreKind } from '@contract';
import type { RankingFilters } from '../core/ranking-filters';
import { Tip } from '../shared/tip';

const GROUPS: { kind: StoreKind; label: string }[] = [
  { kind: 'official', label: 'Lojas oficiais' },
  { kind: 'reseller', label: 'Revendedoras' },
];

@Component({
  selector: 'app-filter-bar',
  imports: [Tip],
  templateUrl: './filter-bar.html',
  styleUrl: './filter-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterBar {
  readonly filters = input.required<RankingFilters>();
  readonly stores = input.required<StoreInfo[]>();
  readonly changed = output<Partial<RankingFilters>>();
  readonly reset = output<void>();

  /** Sliders show their value while dragging and only refetch on release. */
  protected readonly minScoreDraft = linkedSignal(() => this.filters().minScore);
  protected readonly minDiscountDraft = linkedSignal(() => this.filters().minDiscount);

  private readonly selected = computed(
    () => new Set(this.filters().stores ?? this.stores().filter((s) => s.selectedByDefault).map((s) => s.key)),
  );
  protected readonly groups = computed(() =>
    GROUPS.map(({ kind, label }) => ({
      label,
      chips: this.stores()
        .filter((store) => store.kind === kind)
        .map((store) => ({ store, on: store.available && this.selected().has(store.key) })),
    })),
  );

  protected toggle(store: StoreInfo): void {
    const next = new Set(this.selected());
    if (!next.delete(store.key)) next.add(store.key);
    if (next.size > 0) this.changed.emit({ stores: [...next] });
  }
}
