import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

const GAP = 8;
const EDGE = 8;
let nextId = 0;

/**
 * Small animated tooltip for details the UI leaves out. It shows on hover and
 * keyboard focus, sits above the element (below when there is no room) and is
 * attached to <body> so cards with overflow: hidden never clip it.
 * An empty text shows nothing. Styles live in styles.scss (`.tip`).
 */
@Directive({
  selector: '[appTip]',
  host: {
    '(mouseenter)': 'show()',
    '(focus)': 'show()',
    '(mouseleave)': 'hide()',
    '(blur)': 'hide()',
    '(keydown.escape)': 'hide()',
  },
})
export class Tip {
  readonly appTip = input.required<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private tip: HTMLElement | null = null;
  private readonly onScroll = (): void => this.hide();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.hide());
  }

  protected show(): void {
    const text = this.appTip();
    if (this.tip || !text) return;

    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.id = `tip-${nextId++}`;
    tip.setAttribute('role', 'tooltip');
    tip.textContent = text;
    document.body.append(tip);
    this.place(tip);

    this.host.setAttribute('aria-describedby', tip.id);
    window.addEventListener('scroll', this.onScroll, { passive: true, capture: true });
    this.tip = tip;
  }

  protected hide(): void {
    const tip = this.tip;
    if (!tip) return;
    this.tip = null;
    this.host.removeAttribute('aria-describedby');
    window.removeEventListener('scroll', this.onScroll, { capture: true });
    tip.classList.add('tip-leaving');
    tip.addEventListener('animationend', () => tip.remove(), { once: true });
  }

  private place(tip: HTMLElement): void {
    const anchor = this.host.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const below = anchor.top - height - GAP < EDGE;
    const center = anchor.left + anchor.width / 2;
    const left = Math.min(Math.max(center - width / 2, EDGE), window.innerWidth - width - EDGE);

    tip.classList.toggle('tip-below', below);
    tip.style.left = `${left}px`;
    tip.style.top = `${below ? anchor.bottom + GAP : anchor.top - height - GAP}px`;
    tip.style.setProperty('--arrow-x', `${center - left}px`);
  }
}
