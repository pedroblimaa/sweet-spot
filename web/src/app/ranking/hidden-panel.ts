import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { HiddenGame } from '../core/hidden-games.store';
import { SideDrawer } from '../shared/side-drawer';

@Component({
  selector: 'app-hidden-panel',
  imports: [DatePipe, SideDrawer],
  template: `
    <app-side-drawer heading="Ocultos" (close)="close.emit()">
      @if (games().length) {
        <ul>
          @for (game of games(); track game.id) {
            <li animate.leave="row-out">
              <span class="name">{{ game.title }}</span>
              <span class="when">Oculto em {{ game.hiddenAt | date: 'dd MMM' }}</span>
              <button type="button" (click)="restore.emit(game)">Mostrar de novo</button>
            </li>
          }
        </ul>
      } @else {
        <p class="empty">Nada oculto. Use o botão de olho num jogo para tirá-lo do ranking.</p>
      }
    </app-side-drawer>
  `,
  styleUrl: './hidden-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HiddenPanel {
  readonly games = input.required<HiddenGame[]>();
  readonly restore = output<HiddenGame>();
  readonly close = output<void>();
}
