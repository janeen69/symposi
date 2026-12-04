import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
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

describe('AttendeeShellComponent', () => {
  it('shows the event name and label-driven controls only', () => {
    const { host, fixture } = create(AttendeeShellComponent);
    expect(host.querySelector('[data-testid="shell-title"]')?.textContent).toBe('Spring Summit');
    expect(literalText(fixture).replace('SpringSummit', '')).toBe('');
  });

  it('emits sign-out and switch-event', () => {
    const { host, instance } = create(AttendeeShellComponent);
    const seen: string[] = [];
    instance.signOut.subscribe(() => seen.push('out'));
    instance.switchEvent.subscribe(() => seen.push('switch'));
    (host.querySelector('[data-testid="sign-out"]') as HTMLElement).click();
    (host.querySelector('[data-testid="switch-event"]') as HTMLElement).click();
    expect(seen).toEqual(['out', 'switch']);
  });

  it('can hide the tab bar', () => {
    expect(create(AttendeeShellComponent, { showTabs: false }).host.querySelector('[data-testid="switch-event"]')).toBeNull();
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

describe('ManageShellComponent', () => {
  it('moves the menu beside the content from 1024px', () => {
    expect(ManageShellComponent.SPLIT_PANE_QUERY).toBe('(min-width: 1024px)');
    const { host } = create(ManageShellComponent);
    const pane = host.querySelector('ion-split-pane') as HTMLElement & { when: string };
    expect(pane.when).toBe('(min-width: 1024px)');
  });

  it('has a menu behind a toggle for narrower screens, and label-driven text', () => {
    const { host, fixture } = create(ManageShellComponent);
    expect(host.querySelector('ion-menu')).not.toBeNull();
    expect(host.querySelector('[data-testid="menu-toggle"]')).not.toBeNull();
    expect(literalText(fixture).replace('SpringSummit', '')).toBe('');
  });

  it('emits sign-out and show-events from the menu', () => {
    const { host, instance } = create(ManageShellComponent);
    const seen: string[] = [];
    instance.signOut.subscribe(() => seen.push('out'));
    instance.showEvents.subscribe(() => seen.push('events'));
    (host.querySelector('[data-testid="menu-sign-out"]') as HTMLElement).click();
    (host.querySelector('[data-testid="menu-events"]') as HTMLElement).click();
    expect(seen).toEqual(['out', 'events']);
  });

  it('shows the read-only notice for viewers only', () => {
    expect(create(ManageShellComponent).host.querySelector('[data-testid="read-only"]')).toBeNull();
    const viewer = create(ManageShellComponent, { readOnly: true });
    expect(viewer.host.querySelector('[data-testid="read-only"]')?.textContent).toContain('[shell.manage.read_only]');
  });
});
