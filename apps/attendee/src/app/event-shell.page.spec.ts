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

function setup() {
  const signOut = vi.fn(async () => ({ ok: true }));
  TestBed.configureTestingModule({ providers: [provideIonicAngular(), provideRouter([]), { provide: SessionStore, useValue: { signOut } }] });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const store = TestBed.inject(ActiveEventStore);
  const fixture = TestBed.createComponent(EventShellPage);
  const host = fixture.nativeElement as HTMLElement;
  return { store, fixture, host, navigate, signOut, router, shell: () => host.querySelector('sym-attendee-shell') as HTMLElement | null };
}

describe('attendee event shell page', () => {
  it('shows the event name and its colours, on the shell element only', () => {
    const { store, fixture, host, shell } = setup();
    store.resolution.set(found('a', 'Spring Summit', '#112233'));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="shell-title"]')?.textContent).toBe('Spring Summit');
    expect(shell()?.style.getPropertyValue('--ion-color-primary')).toBe('#112233');
    expect(document.documentElement.style.getPropertyValue('--ion-color-primary')).toBe('');
  });

  it('shows the event’s own wording, not another event’s', () => {
    const { store, fixture, host } = setup();
    store.resolution.set(found('a', 'A', null, [{ eventId: 'a', key: 'shell.signout', value: 'Leave A' }]));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="sign-out"]')?.textContent).toContain('Leave A');
    store.resolution.set(found('b', 'B', null));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="sign-out"]')?.textContent).toContain('Sign out');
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
    expect(host.querySelector('sym-attendee-shell')).toBeNull();
  });

  it('offline: shows the offline message', () => {
    const { store, fixture, host } = setup();
    store.resolution.set({ kind: 'offline' });
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="offline"]')).not.toBeNull();
  });

  it('switch event goes to the list asking it not to reopen a single event; sign-out ends the session and goes to sign-in', async () => {
    const { store, fixture, host, navigate, signOut } = setup();
    store.resolution.set(found('a', 'A', null));
    fixture.detectChanges();
    (host.querySelector('[data-testid="switch-event"]') as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/', { state: { switching: true } });
    (host.querySelector('[data-testid="sign-out"]') as HTMLElement).click();
    await fixture.whenStable();
    expect(signOut).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/sign-in');
    expect(store.resolution()).toBeNull();
  });

  it('has the side menu with the areas first and switch event and sign out last, and no tab bar', () => {
    const { store, fixture, host } = setup();
    store.resolution.set(found('a', 'A', null));
    fixture.detectChanges();
    const ids = [...host.querySelectorAll('ion-menu ion-item')].map((i) => i.getAttribute('data-testid'));
    expect(ids).toEqual(['menu-home', 'menu-schedule', 'menu-polls', 'menu-info', 'menu-faq', 'menu-venues', 'switch-event', 'sign-out']);
    expect(host.querySelector('ion-tab-bar')).toBeNull();
    expect(host.querySelector('router-outlet, ion-router-outlet')).not.toBeNull();
  });

  it('chooses an area relative to the event, keeping the query (?org=)', () => {
    const { store, fixture, host, router } = setup();
    store.resolution.set(found('a', 'A', null));
    fixture.detectChanges();
    (host.querySelector('[data-testid="menu-faq"]') as HTMLElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['faq'], expect.objectContaining({ queryParamsHandling: 'preserve' }));
    (host.querySelector('[data-testid="menu-home"]') as HTMLElement).click();
    expect(router.navigate).toHaveBeenLastCalledWith(['.'], expect.objectContaining({ queryParamsHandling: 'preserve' }));
  });
});
