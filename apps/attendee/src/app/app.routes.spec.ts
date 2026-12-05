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

  it('an event has a home and lazy areas for pages, one page, the FAQ and venues, and unknown areas go home', () => {
    const children = route('e/:slug')?.children ?? [];
    expect(children.map((c) => c.path)).toEqual(['', 'schedule', 'schedule/:sessionId', 'polls', 'polls/:pollId', 'pages', 'pages/:pageSlug', 'faq', 'venues', '**']);
    for (const c of children.slice(0, 7)) expect(c.loadComponent, c.path).toBeTypeOf('function');
    expect(children.at(-1)?.redirectTo).toBe('');
  });

  it('the event is resolved once for the parent, not again for each area', () => {
    for (const c of route('e/:slug')?.children ?? []) expect(c.resolve, c.path).toBeUndefined();
  });

  it('unknown addresses go to the event list, which sends signed-out people to sign-in', () => {
    expect(route('**')?.redirectTo).toBe('');
  });

  it('has no organiser routes (those belong to the manage app)', () => {
    expect(appRoutes.map((r) => r.path)).not.toContain('mfa/enrol');
  });
});
