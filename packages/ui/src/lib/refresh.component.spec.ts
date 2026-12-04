import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { RefreshButtonComponent, RefreshIndicatorComponent } from './refresh.component';
import { keyLabels, literalText } from './testing';

function create<T>(component: new () => T, inputs: Record<string, unknown> = {}) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideIonicAngular()] });
  const fixture = TestBed.createComponent(component);
  fixture.componentRef.setInput('labels', keyLabels);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  return { fixture, host: fixture.nativeElement as HTMLElement, instance: fixture.componentInstance };
}

describe('RefreshIndicatorComponent', () => {
  it('refreshing: a loading bar, labelled, and nothing else', () => {
    const { host, fixture } = create(RefreshIndicatorComponent, { refreshing: true, lastRefreshedAt: 1 });
    expect(host.querySelector('[data-testid="refreshing"]')?.getAttribute('aria-label')).toBe('[shell.refresh.updating]');
    expect(host.querySelector('[data-testid="refresh-updated"]')).toBeNull();
    expect(literalText(fixture)).toBe('');
  });

  it('idle: when it was last updated', () => {
    const { host, fixture } = create(RefreshIndicatorComponent, { lastRefreshedAt: Date.UTC(2027, 4, 1, 9, 30) });
    expect(host.querySelector('[data-testid="refresh-updated"]')?.textContent).toContain('[shell.refresh.updated]');
    expect(host.querySelector('time')?.getAttribute('datetime')).toBe('2027-05-01T09:30:00.000Z');
    expect(host.querySelector('[data-testid="refreshing"]')).toBeNull();
    void fixture;
  });

  it('failed, and offline with stored data: say so instead of the time', () => {
    expect(create(RefreshIndicatorComponent, { failed: true, lastRefreshedAt: 1 }).host.querySelector('[data-testid="refresh-failed"]')?.textContent).toContain('[shell.refresh.failed]');
    expect(create(RefreshIndicatorComponent, { offline: true, lastRefreshedAt: 1 }).host.querySelector('[data-testid="refresh-offline"]')?.textContent).toContain('[shell.refresh.offline_stale]');
  });

  it('nothing loaded yet and not refreshing: shows nothing', () => {
    expect(create(RefreshIndicatorComponent).host.textContent?.trim()).toBe('');
  });
});

describe('RefreshButtonComponent', () => {
  const button = (host: HTMLElement) => host.querySelector('[data-testid="refresh-button"]') as HTMLElement & { disabled: boolean };

  it('enabled: label-driven, and emits on press', () => {
    const { host, instance, fixture } = create(RefreshButtonComponent);
    let pressed = 0;
    instance.refresh.subscribe(() => pressed++);
    button(host).click();
    expect(pressed).toBe(1);
    expect(button(host).textContent).toContain('[shell.refresh.button]');
    expect(literalText(fixture)).toBe('');
  });

  it('disabled while refreshing', () => {
    const { host } = create(RefreshButtonComponent, { refreshing: true });
    expect(button(host).disabled).toBe(true);
  });

  it('disabled until the interval ends, with the reason shown, then enabled again without polling', async () => {
    const { host, fixture } = create(RefreshButtonComponent, { nextRefreshAllowedAt: Date.now() + 60 });
    expect(button(host).disabled).toBe(true);
    expect(host.querySelector('[data-testid="refresh-wait"]')?.textContent).toContain('[shell.refresh.try_again_later]');
    await new Promise((r) => setTimeout(r, 120));
    fixture.detectChanges();
    expect(button(host).disabled).toBe(false);
    expect(host.querySelector('[data-testid="refresh-wait"]')).toBeNull();
  });
});
