import { eventListResolver, eventResolver, requireSession } from '@symposi/angular-core';
import { appRoutes } from './app.routes';

const route = (path: string) => appRoutes.find((r) => r.path === path);

describe('attendee routes', () => {
  it('the sign-in screen is public', () => {
    expect(route('sign-in')?.canActivate).toBeUndefined();
  });

  it('the event list, the chooser and every event need a session', () => {
    for (const path of ['', 'choose-event', 'e/:slug']) expect(route(path)?.canActivate, path).toEqual([requireSession]);
  });

  it('the event list is loaded by its resolver before the page shows', () => {
    expect(route('')?.resolve).toEqual({ events: eventListResolver });
  });

  it('events live at /e/:slug and are resolved before the page shows', () => {
    expect(route('e/:slug')?.resolve).toEqual({ event: eventResolver });
  });

  it('unknown addresses go to the event list, which sends signed-out people to sign-in', () => {
    expect(route('**')?.redirectTo).toBe('');
  });

  it('has no organiser routes (those belong to the manage app)', () => {
    expect(appRoutes.map((r) => r.path)).not.toContain('mfa/enrol');
  });
});
