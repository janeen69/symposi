import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { EventListComponent, type EventListItem } from './event-list.component';
import { NotFoundComponent } from './not-found.component';
import { SignOutBarComponent } from './sign-out-bar.component';
import { keyLabels, literalText } from './testing';

const item = (id: string, name: string): EventListItem => ({ id, slug: id, name, startDate: '2027-05-01', endDate: '2027-05-02', organisationId: 'o' });

function create(inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule(); // a test may create more than one component
  TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(EventListComponent);
  fixture.componentRef.setInput('labels', keyLabels);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, instance: fixture.componentInstance };
}

describe('EventListComponent', () => {
  it('empty: shows the empty-state label', () => {
    const { host, fixture } = create();
    expect(host.querySelector('[data-testid="empty"]')?.textContent).toContain('[shell.events.empty_state]');
    expect(literalText(fixture)).toBe('');
  });

  it('one and many: lists each event with an open button', () => {
    const one = create({ events: [item('a', 'Alpha')] });
    expect(one.host.querySelectorAll('[data-testid="event-name"]').length).toBe(1);
    const many = create({ events: [item('a', 'Alpha'), item('b', 'Beta'), item('c', 'Gamma')] });
    expect([...many.host.querySelectorAll('[data-testid="event-name"]')].map((e) => e.textContent)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(many.host.querySelector('[data-testid="empty"]')).toBeNull();
  });

  it('emits the event that was opened', () => {
    const { host, instance } = create({ events: [item('a', 'Alpha'), item('b', 'Beta')] });
    const opened: string[] = [];
    instance.opened.subscribe((e) => opened.push(e.id));
    (host.querySelectorAll('[data-testid="open-event"]')[1] as HTMLElement).click();
    expect(opened).toEqual(['b']);
  });

  it('offline: shows the offline label instead of the empty state', () => {
    const { host } = create({ offline: true });
    expect(host.querySelector('[data-testid="offline"]')?.textContent).toContain('[shell.offline.title]');
    expect(host.querySelector('[data-testid="empty"]')).toBeNull();
  });

  it('loading: shows neither the list nor the empty state', () => {
    const { host } = create({ loading: true, events: [] });
    expect(host.querySelector('[data-testid="empty"]')).toBeNull();
    expect(host.textContent).toContain('[shell.loading]');
  });

  it('can be titled for choosing between events that share an address', () => {
    const { host } = create({ titleKey: 'shell.events.choose_title', introKey: 'shell.events.choose_intro', events: [item('a', 'Alpha')] });
    expect(host.textContent).toContain('[shell.events.choose_title]');
    expect(host.textContent).toContain('[shell.events.choose_intro]');
  });
});

describe('NotFoundComponent', () => {
  it('shows label-driven text and emits back', () => {
    TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.componentRef.setInput('labels', keyLabels);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="not-found-title"]')?.textContent).toContain('[shell.not_found.title]');
    expect(literalText(fixture)).toBe('');
    let back = 0;
    fixture.componentInstance.back.subscribe(() => back++);
    (host.querySelector('[data-testid="not-found-back"]') as HTMLElement).click();
    expect(back).toBe(1);
  });
});

describe('SignOutBarComponent', () => {
  it('shows the sign-out label and emits', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
    const fixture = TestBed.createComponent(SignOutBarComponent);
    fixture.componentRef.setInput('labels', keyLabels);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain('[shell.signout]');
    expect(literalText(fixture)).toBe('');
    let n = 0;
    fixture.componentInstance.signOut.subscribe(() => n++);
    (host.querySelector('[data-testid="sign-out"]') as HTMLElement).click();
    expect(n).toBe(1);
  });
});
