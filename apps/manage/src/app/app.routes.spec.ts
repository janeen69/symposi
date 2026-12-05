import { eventListResolver, eventResolver, requireOrganiserAal2, requireSession } from '@symposi/angular-core';
import { appRoutes } from './app.routes';

const route = (path: string) => appRoutes.find((r) => r.path === path);

describe('manage routes', () => {
  it('the sign-in screen is public', () => {
    expect(route('sign-in')?.canActivate).toBeUndefined();
  });

  it('MFA and no-access pages need a session but not AAL2 (that is how a person reaches AAL2)', () => {
    for (const path of ['mfa/enrol', 'mfa/challenge', 'no-access']) expect(route(path)?.canActivate, path).toEqual([requireSession]);
  });

  it('the event list, the chooser and every event need an organiser role at AAL2', () => {
    for (const path of ['', 'choose-event', 'e/:slug']) expect(route(path)?.canActivate, path).toEqual([requireOrganiserAal2]);
  });

  it('the event list is loaded by its resolver before the page shows', () => {
    expect(route('')?.resolve).toEqual({ events: eventListResolver });
  });

  it('events live at /e/:slug and are resolved before the page shows', () => {
    expect(route('e/:slug')?.resolve).toEqual({ event: eventResolver });
  });

  it('an event’s areas are lazy children of the guarded, resolved event route', () => {
    const children = route('e/:slug')?.children ?? [];
    expect(children.map((c) => c.path)).toEqual(['', 'pages', 'pages/new', 'pages/:id', 'faq', 'venues', 'sessions', 'sessions/new', 'sessions/:id', 'speakers', 'lists', 'polls', 'polls/new', 'polls/:id', 'feedback', 'feedback/:sessionId', 'wording', '**']);
    for (const c of children.filter((c) => c.path !== '**')) expect(c.loadComponent, String(c.path)).toBeTypeOf('function');
    expect(children.at(-1)?.redirectTo).toBe('');
    for (const c of children) expect(c.canActivate, String(c.path)).toBeUndefined(); // the parent's guard covers them
  });

  it('no route other than the public and session-only ones skips the organiser guard', () => {
    const open = new Set(['sign-in', 'mfa/enrol', 'mfa/challenge', 'no-access', '**', 'dev/smoke']);
    for (const r of appRoutes) if (!open.has(r.path ?? '')) expect(r.canActivate, String(r.path)).toEqual([requireOrganiserAal2]);
  });
});
