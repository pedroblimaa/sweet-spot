import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Panel that slides in from the right over a scrim; closes on Esc or a scrim click. */
@Component({
  selector: 'app-side-drawer',
  template: `
    <aside class="panel" role="dialog" aria-modal="true" [attr.aria-label]="heading()" animate.enter="panel-in" animate.leave="panel-out">
      <header>
        <h2>{{ heading() }}</h2>
        <button type="button" class="close" (click)="close.emit()" aria-label="Fechar">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </header>
      <div class="body"><ng-content /></div>
    </aside>
    <div class="scrim" (click)="close.emit()" animate.enter="scrim-in" animate.leave="scrim-out"></div>
  `,
  styleUrl: './side-drawer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close.emit()' },
})
export class SideDrawer {
  readonly heading = input.required<string>();
  readonly close = output<void>();
}
