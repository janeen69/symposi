import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { AUTH_CLIENT, CONTENT_REPOSITORY, LABELS_REPOSITORY, MarkdownComponent } from '@symposi/angular-core';
import { buildFaqTree } from '@symposi/content';
import type { EventContent } from '@symposi/data-access';
import { createEventLabelResolver, type EventLabelResolver } from '@symposi/labels';
import { environment } from '../../environments/environment';

/**
 * DEV-ONLY run-up screen (routed only when isDevMode()). Proves the whole chain in a real browser:
 * sign in by emailed code, per-event labels, RLS-filtered content, and safe Markdown rendering.
 * Not a product screen: the developer controls below are not attendee-facing text and are
 * replaced by real screens (as OpenSpec changes). Attendee-facing text still comes from labels.
 */
@Component({
  selector: 'sym-smoke-page',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, MarkdownComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-header><ion-toolbar><ion-title>Dev smoke (attendee)</ion-title></ion-toolbar></ion-header>
    <ion-content class="ion-padding">
      <section data-testid="auth">
        <p data-testid="status">{{ status() }}</p>
        @if (!signedIn()) {
          <input #email data-testid="email" type="email" placeholder="email" />
          <button data-testid="send-code" (click)="sendCode(email.value)">Send code</button>
          <input #code data-testid="code" inputmode="numeric" placeholder="code" />
          <button data-testid="verify" (click)="verify(email.value, code.value)">Verify</button>
        } @else {
          <button data-testid="load" (click)="load()">Load event</button>
          <button data-testid="sign-out" (click)="signOut()">Sign out</button>
        }
        @if (error(); as e) { <p data-testid="error">{{ e }}</p> }
      </section>

      @if (labels(); as t) {
        <section data-testid="faq">
          <h2>{{ t.t('faq.title') }}</h2>
          @for (row of faq(); track row.group.id) {
            <h3>{{ row.group.title }}</h3>
            @for (entry of row.entries; track entry.id) {
              <details>
                <summary>{{ entry.question }}</summary>
                <sym-markdown [source]="entry.answerMd" />
              </details>
            }
          } @empty {
            <p>{{ t.t('faq.empty_state') }}</p>
          }
        </section>
        <section data-testid="venues">
          <h2>{{ t.t('venues.title') }}</h2>
          @for (v of content()?.venues ?? []; track v.id) {
            <h3>{{ v.name }}</h3>
            @if (v.address) { <p>{{ v.address }}</p> }
            @if (v.notesMd) { <sym-markdown [source]="v.notesMd" /> }
          } @empty {
            <p>{{ t.t('venues.empty_state') }}</p>
          }
        </section>
        <section data-testid="pages">
          @for (p of content()?.infoPages ?? []; track p.id) {
            <h3>{{ p.title }}</h3>
            <sym-markdown [source]="p.bodyMd" />
          } @empty {
            <p>{{ t.t('pages.empty_state') }}</p>
          }
        </section>
      }
    </ion-content>
  `,
})
export class SmokePage {
  private readonly auth = inject(AUTH_CLIENT);
  private readonly labelsRepo = inject(LABELS_REPOSITORY);
  private readonly contentRepo = inject(CONTENT_REPOSITORY);

  protected readonly status = signal('signed out');
  protected readonly signedIn = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly labels = signal<EventLabelResolver | null>(null);
  protected readonly content = signal<EventContent | null>(null);
  protected readonly faq = signal<ReturnType<typeof buildFaqTree<EventContent['faqGroups'][number], EventContent['faqEntries'][number]>>>([]);

  constructor() {
    void this.auth.getSession().then((s) => this.setSession(!!s));
  }

  private setSession(signedIn: boolean) {
    this.signedIn.set(signedIn);
    this.status.set(signedIn ? 'signed in' : 'signed out');
  }

  private resolver(): EventLabelResolver {
    return this.labels() ?? createEventLabelResolver(environment.demoEventId);
  }

  protected async sendCode(email: string) {
    const r = await this.auth.requestEmailCode(email);
    this.error.set(r.ok ? null : this.resolver().t(r.labelKey));
    if (r.ok) this.status.set('code sent');
  }

  protected async verify(email: string, code: string) {
    const r = await this.auth.verifyEmailCode(email, code);
    this.error.set(r.ok ? null : this.resolver().t(r.labelKey));
    if (r.ok) this.setSession(true);
  }

  protected async signOut() {
    await this.auth.signOut();
    this.labels.set(null);
    this.content.set(null);
    this.faq.set([]);
    this.setSession(false);
  }

  protected async load() {
    const eventId = environment.demoEventId;
    const [rows, content] = await Promise.all([this.labelsRepo.listOverrides(eventId), this.contentRepo.listContent(eventId)]);
    this.labels.set(createEventLabelResolver(eventId, rows.ok ? rows.value : []));
    if (!content.ok) {
      this.error.set(this.resolver().t(content.labelKey));
      return;
    }
    this.error.set(null);
    this.content.set(content.value);
    this.faq.set(buildFaqTree(content.value.faqGroups, content.value.faqEntries));
    this.status.set('event loaded');
  }
}
