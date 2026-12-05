import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { ActiveEventStore, SessionStore } from '@symposi/angular-core';
import { createEventLabelResolver } from '@symposi/labels';
import { EventShellPage } from './event-shell.page';

const event = (id: string, name: string, primary: string | null) => ({ id, organisationId: 'o', slug: id, name, status: 'live' as const, startDate: '', endDate: '', timezone: 'UTC', primaryColour: primary, accentColour: null, feedbackWindowHours: 24 });
const found = (id: string, name: string, primary: string | null, rows: { eventId: string; key: string; value: string }[] = []) => ({
  kind: 'found' as const, event: event(id, name, primary), labels: createEventLabelResolver(id, rows),
});

let roles: { eventId: string; roles: string[] }[] = [];

function setup() {
  const signOut = vi.fn(async () => ({ ok: true }));
  TestBed.configureTestingModule({ providers: [provideIonicAngular(), provideRouter([]), { provide: SessionStore, useValue: { signOut, memberships: () => roles } }] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const store = TestBed.inject(ActiveEventStore);
  const fixture = TestBed.createComponent(EventShellPage);
  const host = fixture.nativeElement as HTMLElement;
  return { store, fixture, host, navigate, signOut, shell: () => host.querySelector('sym-manage-shell') as HTMLElement | null };
}

describe('manage event shell page', () => {
  beforeEach(() => { roles = []; });

  it('a viewer sees the read-only notice; an editor or owner does not', () => {
    roles = [{ eventId: 'a', roles: ['organiser_viewer'] }];
    const viewer = setup();
    viewer.store.resolution.set(found('a', 'A', null));
    viewer.fixture.detectChanges();
    expect(viewer.host.querySelector('[data-testid="read-only"]')).not.toBeNull();
    TestBed.resetTestingModule();
    roles = [{ eventId: 'a', roles: ['organiser_editor'] }];
    const editor = setup();
    editor.store.resolution.set(found('a', 'A', null));
    editor.fixture.detectChanges();
    expect(editor.host.querySelector('[data-testid="read-only"]')).toBeNull();
  });

  it('draws the menu from config: the areas first, then the events and sign-out actions, with the open area marked', () => {
    roles = [{ eventId: 'a', roles: ['organiser_editor'] }];
    const { store, fixture, host } = setup();
    store.resolution.set(found('a', 'A', null));
    fixture.detectChanges();
    const ids = Array.from(host.querySelectorAll('[data-testid^="menu-"]')).map((e) => e.getAttribute('data-testid')).filter((id) => id !== 'menu-toggle');
    expect(ids).toEqual(['menu-overview', 'menu-pages', 'menu-faq', 'menu-venues', 'menu-sessions', 'menu-speakers', 'menu-lists', 'menu-polls', 'menu-feedback', 'menu-wording', 'menu-events', 'menu-sign-out']);
    expect(host.querySelector('[data-testid="menu-overview"]')?.getAttribute('aria-current')).toBe('page');
    expect(host.querySelector('[data-testid="menu-pages"]')?.getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('router-outlet')).not.toBeNull();
  });

  it('shows the event name and its colours, on the shell element only', () => {
    const { store, fixture, host, shell } = setup();
    store.resolution.set(found('a', 'Spring Summit', '#112233'));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="event-title"]')?.textContent).toBe('Spring Summit');
    expect(shell()?.style.getPropertyValue('--ion-color-primary')).toBe('#112233');
    expect(document.documentElement.style.getPropertyValue('--ion-color-primary')).toBe('');
  });

  it('shows the event’s own wording, not another event’s', () => {
    const { store, fixture, host } = setup();
    store.resolution.set(found('a', 'A', null, [{ eventId: 'a', key: 'shell.signout', value: 'Leave A' }]));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="menu-sign-out"]')?.textContent).toContain('Leave A');
    store.resolution.set(found('b', 'B', null));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="menu-sign-out"]')?.textContent).toContain('Sign out');
  });

  it('switching from A to B leaves no data or colours of A', () => {
    const { store, fixture, host, shell } = setup();
    store.resolution.set(found('a', 'Event A', '#112233'));
    fixture.detectChanges();
    store.clear(); // what the resolver does first
    fixture.detectChanges();
    expect(shell()).toBeNull();
    expect(host.textContent).not.toContain('Event A');
    store.resolution.set(found('b', 'Event B', null));
    fixture.detectChanges();
    expect(host.textContent).toContain('Event B');
    expect(host.textContent).not.toContain('Event A');
    expect(shell()?.style.getPropertyValue('--ion-color-primary')).toBe('');
  });

  it('not found: shows the not-found state and nothing else', () => {
    const { store, fixture, host } = setup();
    store.resolution.set({ kind: 'notFound' });
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="not-found-title"]')?.textContent).toBe('We could not find that event');
    expect(host.querySelector('sym-manage-shell')).toBeNull();
  });

  it('offline: shows the offline message', () => {
    const { store, fixture, host } = setup();
    store.resolution.set({ kind: 'offline' });
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="offline"]')).not.toBeNull();
  });

  it('the menu goes to the event list; sign-out ends the session and goes to sign-in', async () => {
    const { store, fixture, host, navigate, signOut } = setup();
    store.resolution.set(found('a', 'A', null));
    fixture.detectChanges();
    (host.querySelector('[data-testid="menu-events"]') as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/');
    (host.querySelector('[data-testid="menu-sign-out"]') as HTMLElement).click();
    await fixture.whenStable();
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/sign-in');
    expect(store.resolution()).toBeNull();
  });
});
