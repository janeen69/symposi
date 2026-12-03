import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventLabelsLoader, type LabelsCache, type TranslocoLoaderShape } from './loader';
import type { LabelRow } from './overrides';
import type { Translation } from './translation';

const defaults = { 'home.title': 'Welcome', 'home.sub': 'Hello', 'agenda.empty': 'None' };
const row = (eventId: string, key: string, value: string): LabelRow => ({ eventId, key, value });
const get = (t: Translation, path: string) => path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], t);

function memoryCache(initial: LabelRow[] | null = null) {
  let stored = initial;
  const writes: LabelRow[][] = [];
  const cache: LabelsCache = { read: async () => stored, write: async (_id, rows) => { stored = rows; writes.push(rows); } };
  return { cache, writes, stored: () => stored };
}

test('defaults with the event’s overrides applied, read from the network', async () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => [row('e1', 'home.title', 'Summit'), row('e1', 'agenda.empty', 'Soon')] });
  const t = await loader.getTranslation('en');
  assert.equal(get(t, 'home.title'), 'Summit');
  assert.equal(get(t, 'agenda.empty'), 'Soon');
  assert.equal(get(t, 'home.sub'), 'Hello', 'every other registered key still has its default');
  assert.equal(loader.source, 'network');
});

test('source is null before the first load', () => {
  assert.equal(createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => [] }).source, null);
});

test('a failed fetch with nothing cached returns the defaults and says so', async () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => { throw new TypeError('Failed to fetch'); } });
  const t = await loader.getTranslation('en');
  assert.equal(get(t, 'home.title'), 'Welcome');
  assert.equal(loader.source, 'defaults');
});

test('a failed fetch falls back to the cached set', async () => {
  const { cache } = memoryCache([row('e1', 'home.title', 'Cached wording')]);
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, cache, fetchOverrides: async () => { throw new Error('offline'); } });
  const t = await loader.getTranslation('en');
  assert.equal(get(t, 'home.title'), 'Cached wording');
  assert.equal(loader.source, 'cache');
});

test('a successful fetch replaces the cached set wholesale, so a reset label disappears', async () => {
  const m = memoryCache([row('e1', 'home.title', 'Old'), row('e1', 'agenda.empty', 'Old too')]);
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, cache: m.cache, fetchOverrides: async () => [row('e1', 'home.title', 'New')] });
  await loader.getTranslation('en');
  assert.deepEqual(m.stored(), [row('e1', 'home.title', 'New')]);
  const offline = createEventLabelsLoader({ eventId: 'e1', defaults, cache: m.cache, fetchOverrides: async () => { throw new Error('offline'); } });
  assert.equal(get(await offline.getTranslation('en'), 'agenda.empty'), 'None', 'the reset label is back to its default from cache');
});

test('a failing cache never breaks loading', async () => {
  const throwing: LabelsCache = { read: async () => { throw new Error('idb broke'); }, write: async () => { throw new Error('idb broke'); } };
  const ok = createEventLabelsLoader({ eventId: 'e1', defaults, cache: throwing, fetchOverrides: async () => [row('e1', 'home.title', 'Live')] });
  assert.equal(get(await ok.getTranslation('en'), 'home.title'), 'Live');
  assert.equal(ok.source, 'network', 'a failed cache write does not turn a good fetch into a fallback');
  const offline = createEventLabelsLoader({ eventId: 'e1', defaults, cache: throwing, fetchOverrides: async () => { throw new Error('offline'); } });
  assert.equal(get(await offline.getTranslation('en'), 'home.title'), 'Welcome');
  assert.equal(offline.source, 'defaults');
});

test('a cache that throws synchronously is handled too', async () => {
  const sync: LabelsCache = { read: () => { throw new Error('sync boom'); }, write: () => { throw new Error('sync boom'); } };
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, cache: sync, fetchOverrides: async () => [row('e1', 'home.title', 'Live')] });
  assert.equal(get(await loader.getTranslation('en'), 'home.title'), 'Live');
  assert.equal(loader.source, 'network');
});

test('a fetch that never answers falls back after the timeout', async () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, timeoutMs: 20, fetchOverrides: () => new Promise<LabelRow[]>(() => undefined) });
  const started = Date.now();
  const t = await loader.getTranslation('en');
  assert.ok(Date.now() - started < 1000, 'did not hang');
  assert.equal(get(t, 'home.title'), 'Welcome');
  assert.equal(loader.source, 'defaults');
});

test('any language returns the English translation', async () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => [row('e1', 'home.title', 'Summit')] });
  assert.deepEqual(await loader.getTranslation('fr'), await loader.getTranslation('en'));
  assert.equal(get(await loader.getTranslation('de'), 'home.title'), 'Summit');
});

test('rows of another event, unknown keys and invalid values never reach the translation', async () => {
  const loader = createEventLabelsLoader({
    eventId: 'e1', defaults,
    fetchOverrides: async () => [row('e2', 'home.title', 'WRONG EVENT'), row('e1', 'future.key.x', 'unknown'), row('e1', 'home.sub', 'bad\u0000char'), row('e1', 'agenda.empty', 'Fine')],
  });
  const t = await loader.getTranslation('en');
  assert.equal(get(t, 'home.title'), 'Welcome');
  assert.equal(get(t, 'future.key.x'), undefined);
  assert.equal(get(t, 'home.sub'), 'Hello');
  assert.equal(get(t, 'agenda.empty'), 'Fine');
});

test('wording is plain strings: markup comes through literally', async () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => [row('e1', 'home.title', '<b>x</b>')] });
  assert.equal(get(await loader.getTranslation('en'), 'home.title'), '<b>x</b>');
});

test('two loaders for two events stay separate', async () => {
  const all = [row('e1', 'home.title', 'Summit'), row('e2', 'home.title', 'Forum')];
  const a = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => all });
  const b = createEventLabelsLoader({ eventId: 'e2', defaults, fetchOverrides: async () => all });
  assert.equal(get(await a.getTranslation('en'), 'home.title'), 'Summit');
  assert.equal(get(await b.getTranslation('en'), 'home.title'), 'Forum');
});

test('each call refreshes the source', async () => {
  let fail = false;
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => { if (fail) throw new Error('x'); return []; } });
  await loader.getTranslation('en');
  assert.equal(loader.source, 'network');
  fail = true;
  await loader.getTranslation('en');
  assert.equal(loader.source, 'defaults');
});

test('matches the shape Transloco expects of a loader', () => {
  const loader = createEventLabelsLoader({ eventId: 'e1', defaults, fetchOverrides: async () => [] });
  // Transloco's TranslocoLoader: getTranslation(lang, data?) => Observable<Translation> | Promise<Translation>.
  const asTransloco: TranslocoLoaderShape = loader;
  assert.equal(typeof asTransloco.getTranslation, 'function');
  assert.ok(loader.getTranslation('en') instanceof Promise);
});
