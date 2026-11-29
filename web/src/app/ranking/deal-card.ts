import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type { RankedDeal } from '@contract';
import { Tip } from '../shared/tip';
import type { ViewMode } from '../core/ranking-filters';
import { approxBrl } from '../core/money';

/** "143,6 mil": Angular's number pipe has no compact notation. */
const compactCount = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

const oneDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Steam's review summaries, as the Brazilian store writes them. */
const STEAM_LABELS: Record<string, string> = {
  'Overwhelmingly Positive': 'Extremamente positivas',
  'Very Positive': 'Muito positivas',
  Positive: 'Positivas',
  'Mostly Positive': 'Ligeiramente positivas',
  Mixed: 'Neutras',
  'Mostly Negative': 'Ligeiramente negativas',
  Negative: 'Negativas',
  'Very Negative': 'Muito negativas',
  'Overwhelmingly Negative': 'Extremamente negativas',
};

type CoverStep = 'cover' | 'fallback' | 'title';

@Component({
  selector: 'app-deal-card',
  imports: [CurrencyPipe, Tip],
  templateUrl: './deal-card.html',
  styleUrl: './deal-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DealCard {
  readonly deal = input.required<RankedDeal>();
  readonly position = input.required<number>();
  readonly layout = input<ViewMode>('cards');
  readonly usdToBrl = input<number | null>(null);
  readonly hide = output<RankedDeal>();

  protected readonly approx = computed(() => approxBrl(this.deal().best.price, this.usdToBrl()));
  protected readonly metacriticTone = computed(() => {
    const score = this.deal().quality.metacritic;
    if (score === null) return null;
    return score >= 75 ? 'high' : score >= 50 ? 'mid' : 'low';
  });
  /** "2020 · Ação, RPG" */
  protected readonly metaLine = computed(() => {
    const { releaseYear, genres } = this.deal();
    return [releaseYear, genres.join(', ')].filter(Boolean).join(' · ');
  });
  protected readonly rankTitle = computed(() => {
    const { rank, quality } = this.deal();
    const pct = (share: number): number => Math.round(share * 100);
    return [
      `Pontuação ${oneDecimal.format(rank.score)}`,
      `Qualidade para o ranking: ${pct(rank.quality)}/100`,
      ...(quality.metacritic === null ? ['Metacritic ausente: zero nesse critério'] : []),
      `Popularidade: ${pct(rank.popularity)}/100`,
      `Desconto: ${pct(rank.deal)}%`,
      rank.recency === null ? 'Atualidade: 0/100 (ano desconhecido)' : `Atualidade: ${pct(rank.recency)}/100`,
      'Menor histórico desempata pontuações iguais',
    ].join('\n');
  });
  protected readonly steamTitle = computed(() => {
    const { steamPercent, steamCount, steamLabel } = this.deal().quality;
    const label = steamLabel ? (STEAM_LABELS[steamLabel] ?? steamLabel) : 'Avaliações';
    return `${label} na Steam\n${steamPercent}% positivas de ${compactCount.format(steamCount)} reviews`;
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
