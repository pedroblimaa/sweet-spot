import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DealsResponse, Platform, SourceStatus } from '@contract';

const SOURCES: { key: keyof SourceStatus; name: string; role: string; whenOff: string }[] = [
  {
    key: 'cheapshark',
    name: 'CheapShark',
    role: 'Preços, Metacritic e menor preço',
    whenOff: 'Fora do ar agora',
  },
  {
    key: 'steamBr',
    name: 'Steam BR',
    role: 'Preço em reais e gêneros',
    whenOff: 'Fora do ar agora',
  },
  {
    key: 'itad',
    name: 'IsThereAnyDeal',
    role: 'Preços em reais em todas as lojas',
    whenOff: 'Coloque ITAD_API_KEY no api/.env',
  },
  {
    key: 'ggdeals',
    name: 'GG.deals',
    role: 'Preço em key shops',
    whenOff: 'Coloque GGDEALS_API_KEY no api/.env',
  },
];
const PS_SOURCES: typeof SOURCES = [
  {
    key: 'playstation',
    name: 'PS Store BR',
    role: 'Preços e avaliações',
    whenOff: 'Aguardando coleta',
  },
  {
    key: 'metacritic',
    name: 'Metacritic',
    role: 'Nota da versão PS5',
    whenOff: 'Sem notas coletadas',
  },
  {
    key: 'history',
    name: 'Histórico',
    role: 'Mínimos importados e coletas próprias',
    whenOff: 'Histórico ainda não disponível',
  },
];

/** Which price sources answered this ranking, and the dollar rate used to convert. */
@Component({
  selector: 'app-source-list',
  imports: [CurrencyPipe, DatePipe],
  template: `
    <h3 id="sources-title">Fontes de dados</h3>
    <ul aria-labelledby="sources-title">
      @for (source of sources(); track source.key) {
        <li [class.on]="source.on">
          <span class="dot" aria-hidden="true"></span>
          <span class="source-name">{{ source.name }}</span>
          <span class="source-state">{{ source.on ? 'Ligada' : 'Desligada' }}</span>
          <span class="source-role">{{ source.on ? source.role : source.whenOff }}</span>
        </li>
      }
    </ul>
    @if (rate(); as r) {
      <p class="rate">
        Dólar: <strong>US$ 1 = {{ r.rate | currency: 'BRL' }}</strong>
        <span>Cotação do BCE de {{ r.date | date: 'dd/MM' : 'UTC' }}, usada nas conversões.</span>
      </p>
    }
  `,
  styleUrl: './source-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceList {
  readonly status = input.required<SourceStatus>();
  readonly rate = input<DealsResponse['usdToBrl']>(null);
  readonly platform = input<Platform>('pc');

  protected readonly sources = computed(() =>
    (this.platform() === 'ps5' ? PS_SOURCES : SOURCES).map((source) => ({
      ...source,
      on: this.status()[source.key],
    })),
  );
}
