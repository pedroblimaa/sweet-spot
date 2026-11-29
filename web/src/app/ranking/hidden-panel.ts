import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { HiddenGame } from '../core/hidden-games.store';

@Component({
  selector: 'app-hidden-panel',
  imports: [DatePipe],
  template: `
    <aside class="panel" role="dialog" aria-labelledby="hidden-title" animate.enter="panel-in" animate.leave="panel-out">
      <header>
        <h2 id="hidden-title">Ocultos</h2>
        <button type="button" class="close" (click)="close.emit()" aria-label="Fechar">✕</button>
      </header>
      @if (games().length) {
        <ul>
          @for (game of games(); track game.id) {
            <li animate.leave="row-out">
              <span class="name">{{ game.title }}</span>
              <span class="when">{{ game.hiddenAt | date: 'dd MMM' }}</span>
              <button type="button" (click)="restore.emit(game)">Mostrar de novo</button>
            </li>
          }
        </ul>
      } @else {
        <p class="empty">Nada oculto. Use "Não me interessa" num jogo para tirá-lo do ranking.</p>
      }
    </aside>
    <div class="scrim" (click)="close.emit()" animate.enter="scrim-in" animate.leave="scrim-out"></div>
  `,
  styleUrl: './hidden-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close.emit()' },
})
export class HiddenPanel {
  readonly games = input.required<HiddenGame[]>();
  readonly restore = output<HiddenGame>();
  readonly close = output<void>();
}
