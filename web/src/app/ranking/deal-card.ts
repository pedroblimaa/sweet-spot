import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { RankedDeal } from '@contract';
import { approxBrl } from '../core/money';

/** "143,6 mil": Angular's number pipe has no compact notation. */
const compactCount = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

type CoverStep = 'cover' | 'fallback' | 'title';

@Component({
  selector: 'app-deal-card',
  imports: [CurrencyPipe, DecimalPipe],
  templateUrl: './deal-card.html',
  styleUrl: './deal-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealCard {
  readonly deal = input.required<RankedDeal>();
  readonly position = input.required<number>();
  readonly usdToBrl = input<number | null>(null);
  readonly hide = output<RankedDeal>();

  protected readonly approx = computed(() => approxBrl(this.deal().best.price, this.usdToBrl()));
  protected readonly metacriticTone = computed(() => {
    const score = this.deal().quality.metacritic;
    if (score === null) return null;
    return score >= 75 ? 'high' : score >= 50 ? 'mid' : 'low';
  });
  protected readonly steamReviews = computed(() => compactCount.format(this.deal().quality.steamCount));
  /** How many times the all-time low today's price is; the template shows it only when not at the low. */
  protected readonly timesLow = computed(() => {
    const ratio = this.deal().rank.historyRatio;
    return ratio ? 1 / ratio : null;
  });

  /** Steam header first, then CheapShark's capsule, then the title as text. */
  protected readonly coverStep = signal<CoverStep>('cover');
  protected readonly coverSrc = computed(() =>
    this.coverStep() === 'cover' ? this.deal().coverUrl : this.deal().coverFallbackUrl,
  );

  protected coverFailed(): void {
    this.coverStep.set(this.coverStep() === 'cover' && this.deal().coverFallbackUrl ? 'fallback' : 'title');
  }
}
