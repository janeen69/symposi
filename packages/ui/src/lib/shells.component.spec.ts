import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import type { MenuEntry } from './menu';
import { AttendeeShellComponent, ManageShellComponent } from './shells.component';
import { keyLabels, literalText } from './testing';

function create<T>(component: new () => T, inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule(); // a test may create more than one component
  TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(component);
  fixture.componentRef.setInput('labels', keyLabels);
  fixture.componentRef.setInput('title', 'Spring Summit');
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, instance: fixture.componentInstance };
}

const ENTRIES: MenuEntry[] = [
  { id: 'home', labelKey: 'nav.home', icon: 'home-outline', path: '' },
  { id: 'info', labelKey: 'pages.title', icon: 'information-circle-outline', path: 'pages' },
  { id: 'faq', labelKey: 'faq.title', icon: 'help-circle-outline', path: 'faq' },
  { id: 'venues', labelKey: 'venues.title', icon: 'location-outline', path: 'venues' },
  { id: 'switch-event', labelKey: 'shell.events.switch', icon: 'swap-horizontal-outline', action: 'switchEvent' },
  { id: 'sign-out', labelKey: 'shell.signout', icon: 'log-out-outline', action: 'signOut' },
];
const items = (host: HTMLElement) => [...host.querySelectorAll('ion-menu ion-item')] as HTMLElement[];

describe('AttendeeShellComponent', () => {
  it('shows the event name and label-driven controls only', () => {
    const { host, fixture } = create(AttendeeShellComponent, { entries: ENTRIES });
    expect(host.querySelector('[data-testid="shell-title"]')?.textContent).toBe('Spring Summit');
    expect(literalText(fixture).replace(/SpringSummit/g, '')).toBe('');
  });

  it('has a menu button named by a label key, and the menu is closed by default', () => {
    const { host } = create(AttendeeShellComponent, { entries: ENTRIES });
    expect(host.querySelector('[data-testid="menu-toggle"]')?.getAttribute('aria-label')).toBe('[nav.menu]');
    expect(host.querySelector('ion-menu')?.classList.contains('show-menu')).toBe(false);
  });

  it('draws the entries in the configured order, switch event and sign out last, each with its icon', () => {
    const { host } = create(AttendeeShellComponent, { entries: ENTRIES });
    expect(items(host).map((i) => i.textContent?.trim())).toEqual(['[nav.home]', '[pages.title]', '[faq.title]', '[venues.title]', '[shell.events.switch]', '[shell.signout]']);
    expect(items(host).map((i) => (i.querySelector('ion-icon') as (HTMLElement & { name?: string }) | null)?.name)).toEqual(ENTRIES.map((e) => e.icon));
    expect(items(host).slice(-2).map((i) => i.getAttribute('data-testid'))).toEqual(['switch-event', 'sign-out']);
  });

  it('shows an entry without an icon, or with an unknown one, and nothing fails', () => {
    const { host } = create(AttendeeShellComponent, { entries: [{ id: 'a', labelKey: 'nav.home', path: '' }, { id: 'b', labelKey: 'faq.title', icon: 'no-such-icon', path: 'faq' }] });
    expect(items(host)).toHaveLength(2);
    expect(items(host)[0].querySelector('ion-icon')).toBeNull();
  });

  it('marks the open area as current', () => {
    const { host } = create(AttendeeShellComponent, { entries: ENTRIES, activeId: 'faq' });
    expect(items(host).map((i) => i.getAttribute('aria-current'))).toEqual([null, null, 'page', null, null, null]);
  });

  it('reports a chosen area, switch-event and sign-out', () => {
    const { host, instance } = create(AttendeeShellComponent, { entries: ENTRIES });
    const seen: string[] = [];
    instance.navigate.subscribe((e) => seen.push(`go:${e.path}`));
    instance.signOut.subscribe(() => seen.push('out'));
    instance.switchEvent.subscribe(() => seen.push('switch'));
    (host.querySelector('[data-testid="menu-faq"]') as HTMLElement).click();
    (host.querySelector('[data-testid="switch-event"]') as HTMLElement).click();
    (host.querySelector('[data-testid="sign-out"]') as HTMLElement).click();
    expect(seen).toEqual(['go:faq', 'switch', 'out']);
  });

  it('has no tab bar: switch event and sign out are only in the menu', () => {
    const { host } = create(AttendeeShellComponent, { entries: ENTRIES });
    expect(host.querySelector('ion-tab-bar, ion-footer')).toBeNull();
    expect(host.querySelectorAll('[data-testid="sign-out"]')).toHaveLength(1);
    expect(host.querySelector('ion-header [data-testid="sign-out"]')).toBeNull();
  });

  it('gives each shell its own content id, so stacked pages cannot clash', () => {
    const a = create(AttendeeShellComponent, { entries: ENTRIES }).host.querySelector('.ion-page')?.id;
    const b = create(AttendeeShellComponent, { entries: ENTRIES }).host.querySelector('.ion-page')?.id;
    expect(a).not.toBe(b);
  });

  it('puts the event colours on its own element, not on :root, and replaces them for the next event', () => {
    const before = document.documentElement.getAttribute('style') ?? '';
    const { host, fixture } = create(AttendeeShellComponent, { colours: { primary: '#112233', accent: null } });
    expect(host.style.getPropertyValue('--ion-color-primary')).toBe('#112233');
    expect(document.documentElement.getAttribute('style') ?? '').toBe(before);
    fixture.componentRef.setInput('colours', { primary: '#445566', accent: null });
    fixture.detectChanges();
    expect(host.style.getPropertyValue('--ion-color-primary')).toBe('#445566');
    fixture.componentRef.setInput('colours', null);
    fixture.detectChanges();
    expect(host.style.getPropertyValue('--ion-color-primary')).toBe('');
  });
});

const MANAGE_ENTRIES: MenuEntry[] = [
  { id: 'overview', labelKey: 'manage.nav.overview', icon: 'speedometer-outline', path: '' },
  { id: 'pages', labelKey: 'manage.nav.pages', icon: 'document-text-outline', path: 'pages' },
  { id: 'faq', labelKey: 'manage.nav.faq', icon: 'help-circle-outline', path: 'faq' },
  { id: 'venues', labelKey: 'manage.nav.venues', icon: 'location-outline', path: 'venues' },
  { id: 'wording', labelKey: 'manage.nav.wording', icon: 'text-outline', path: 'wording' },
  { id: 'events', labelKey: 'shell.events.title', icon: 'albums-outline', action: 'showEvents' },
  { id: 'sign-out', labelKey: 'shell.signout', icon: 'log-out-outline', action: 'signOut' },
];
const manageItems = (host: HTMLElement) => [...host.querySelectorAll('ion-menu ion-item')] as HTMLElement[];

describe('ManageShellComponent', () => {
  it('moves the menu beside the content from 1024px', () => {
    expect(ManageShellComponent.SPLIT_PANE_QUERY).toBe('(min-width: 1024px)');
    const { host } = create(ManageShellComponent, { entries: MANAGE_ENTRIES });
    const pane = host.querySelector('ion-split-pane') as HTMLElement & { when: string };
    expect(pane.when).toBe('(min-width: 1024px)');
  });

  it('has a menu behind a toggle for narrower screens, and label-driven text', () => {
    const { host, fixture } = create(ManageShellComponent, { entries: MANAGE_ENTRIES });
    expect(host.querySelector('ion-menu')).not.toBeNull();
    expect(host.querySelector('[data-testid="menu-toggle"]')).not.toBeNull();
    expect(literalText(fixture).replace(/SpringSummit/g, '')).toBe('');
  });

  it('draws the configured entries in order with their icons, the areas first and the actions last', () => {
    const { host } = create(ManageShellComponent, { entries: MANAGE_ENTRIES });
    expect(manageItems(host).map((i) => i.getAttribute('data-testid'))).toEqual(MANAGE_ENTRIES.map((e) => `menu-${e.id}`));
    expect(manageItems(host).map((i) => (i.querySelector('ion-icon') as (HTMLElement & { name?: string }) | null)?.name)).toEqual(MANAGE_ENTRIES.map((e) => e.icon));
  });

  it('shows an entry without an icon or with an unknown one, and marks the open area', () => {
    const { host } = create(ManageShellComponent, { entries: [{ id: 'a', labelKey: 'manage.nav.faq', path: 'faq' }, { id: 'b', labelKey: 'manage.nav.pages', icon: 'nope', path: 'pages' }], activeId: 'b' });
    expect(manageItems(host)).toHaveLength(2);
    expect(manageItems(host)[0].querySelector('ion-icon')).toBeNull();
    expect(manageItems(host).map((i) => i.getAttribute('aria-current'))).toEqual([null, 'page']);
  });

  it('reports a chosen area, show-events and sign-out from the menu', () => {
    const { host, instance } = create(ManageShellComponent, { entries: MANAGE_ENTRIES });
    const seen: string[] = [];
    instance.navigate.subscribe((e) => seen.push(`go:${e.path}`));
    instance.signOut.subscribe(() => seen.push('out'));
    instance.showEvents.subscribe(() => seen.push('events'));
    (host.querySelector('[data-testid="menu-faq"]') as HTMLElement).click();
    (host.querySelector('[data-testid="menu-sign-out"]') as HTMLElement).click();
    (host.querySelector('[data-testid="menu-events"]') as HTMLElement).click();
    expect(seen).toEqual(['go:faq', 'out', 'events']);
  });

  it('shows the read-only notice for viewers only', () => {
    expect(create(ManageShellComponent, { entries: MANAGE_ENTRIES }).host.querySelector('[data-testid="read-only"]')).toBeNull();
    const viewer = create(ManageShellComponent, { entries: MANAGE_ENTRIES, readOnly: true });
    expect(viewer.host.querySelector('[data-testid="read-only"]')?.textContent).toContain('[shell.manage.read_only]');
  });
});
