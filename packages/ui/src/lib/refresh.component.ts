import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { IonButton } from '@ionic/angular';
import type { Labels } from './labels';

/**
 * Says what the stored data is doing: a loading bar while it refreshes, otherwise when it was last
 * updated, or that the last refresh failed or the device is offline. Presentation only: the caller
 * passes the state of a cached read; every word is a label key.
 */
@Component({
  selector: 'sym-refresh-indicator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // A plain CSS bar rather than ion-progress-bar: that Ionic component costs about 24 kB in both apps' initial bundle.
  styles: `
    .bar { height: 4px; overflow: hidden; background: var(--ion-color-step-100, #e6e6e6); border-radius: 2px; }
    .bar::after { content: ''; display: block; height: 100%; width: 40%; background: var(--ion-color-primary, #3880ff); animation: slide 1.2s ease-in-out infinite; }
    @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
    @media (prefers-reduced-motion: reduce) { .bar::after { width: 100%; animation: none; opacity: 0.6; } }
  `,
  template: `
    @if (refreshing()) {
      <div class="bar" role="progressbar" data-testid="refreshing" [attr.aria-label]="labels().t('shell.refresh.updating')"></div>
    } @else if (failed()) {
      <p data-testid="refresh-failed" role="status">{{ labels().t('shell.refresh.failed') }}</p>
    } @else if (offline() && lastRefreshedAt() !== null) {
      <p data-testid="refresh-offline" role="status">{{ labels().t('shell.refresh.offline_stale') }}</p>
    } @else if (lastRefreshedAt() !== null) {
      <p data-testid="refresh-updated">{{ labels().t('shell.refresh.updated') }} <time [attr.datetime]="iso()">{{ time() }}</time></p>
    }
  `,
})
export class RefreshIndicatorComponent {
  readonly labels = input.required<Labels>();
  readonly refreshing = input(false);
  /** Device-clock time (ms) of the last successful refresh, or null when nothing has loaded yet. */
  readonly lastRefreshedAt = input<number | null>(null);
  readonly failed = input(false);
  readonly offline = input(false);

  protected readonly iso = computed(() => {
    const at = this.lastRefreshedAt();
    return at === null ? null : new Date(at).toISOString();
  });
  protected readonly time = computed(() => {
    const at = this.lastRefreshedAt();
    return at === null ? '' : new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  });
}

/**
 * The refresh button. It is disabled while a refresh is running and until `nextRefreshAllowedAt`
 * (the table's minimum interval), and says why, so pressing it repeatedly cannot flood the server.
 */
@Component({
  selector: 'sym-refresh-button',
  imports: [IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-button data-testid="refresh-button" fill="clear" [disabled]="disabled()" [attr.aria-describedby]="waiting() ? 'refresh-wait' : null" (click)="refresh.emit()">
      {{ labels().t('shell.refresh.button') }}
    </ion-button>
    @if (waiting()) {
      <span id="refresh-wait" data-testid="refresh-wait">{{ labels().t('shell.refresh.try_again_later') }}</span>
    }
  `,
})
export class RefreshButtonComponent {
  readonly labels = input.required<Labels>();
  readonly refreshing = input(false);
  /** Earliest time (ms) a refresh is accepted; null when one is allowed now. */
  readonly nextRefreshAllowedAt = input<number | null>(null);
  readonly refresh = output<void>();

  private readonly now = signal(Date.now());
  protected readonly waiting = computed(() => {
    const at = this.nextRefreshAllowedAt();
    return at !== null && at > this.now();
  });
  protected readonly disabled = computed(() => this.refreshing() || this.waiting());

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Re-enable the button when the interval ends, without polling.
    effect(() => {
      const at = this.nextRefreshAllowedAt();
      clearTimeout(timer);
      this.now.set(Date.now());
      if (at !== null && at > Date.now()) timer = setTimeout(() => this.now.set(Date.now()), at - Date.now() + 5);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
