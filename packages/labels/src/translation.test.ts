import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LABEL_DEFAULTS } from '@symposi/domain';
import { buildTranslation, type Translation } from './translation';

const get = (t: Translation, path: string): unknown => path.split('.').reduce<unknown>((n, k) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[k] : undefined), t);

test('nests dotted keys and carries the defaults', () => {
  const t = buildTranslation(new Map(), { 'home.title': 'Welcome', 'home.sub.line': 'Hi', 'agenda.empty': 'None' });
  assert.deepEqual(t, { home: { title: 'Welcome', sub: { line: 'Hi' } }, agenda: { empty: 'None' } });
});

test('overrides replace the default for their key only', () => {
  const t = buildTranslation(new Map([['home.title', 'Summit']]), { 'home.title': 'Welcome', 'agenda.empty': 'None' });
  assert.equal(get(t, 'home.title'), 'Summit');
  assert.equal(get(t, 'agenda.empty'), 'None');
});

test('the real registry: every key is found by its dotted path with its default', () => {
  const t = buildTranslation(new Map());
  for (const [key, text] of Object.entries(LABEL_DEFAULTS)) assert.equal(get(t, key), text, key);
  assert.equal(get(t, 'auth.error.generic'), 'Something went wrong. Please try again.');
});

test('a key that would be both text and a group is skipped, not fatal', () => {
  assert.doesNotThrow(() => buildTranslation(new Map(), { 'a.b': 'text', 'a.b.c': 'nested' }));
  const t = buildTranslation(new Map(), { 'a.b': 'text', 'a.b.c': 'nested', 'x.y': 'ok' });
  assert.equal(get(t, 'a.b'), 'text');
  assert.equal(get(t, 'x.y'), 'ok');
});

test('keys named like Object properties cannot touch prototypes', () => {
  const t = buildTranslation(new Map(), { 'constructor.name': 'c', 'toString.x': 't', 'hasOwnProperty.y': 'h', 'prototype.z': 'p' });
  assert.equal(({} as Record<string, unknown>).name, undefined, 'Object.prototype not polluted');
  assert.equal(({} as Record<string, unknown>).x, undefined);
  assert.equal(get(t, 'constructor.name'), 'c');
  assert.equal(get(t, 'toString.x'), 't');
  assert.equal(Object.getPrototypeOf(t), Object.prototype);
});

test('does not mutate the defaults or the overrides', () => {
  const defaults = { 'a.b': 'x' };
  const overrides = new Map([['a.b', 'y']]);
  buildTranslation(overrides, defaults);
  assert.deepEqual(defaults, { 'a.b': 'x' });
  assert.deepEqual([...overrides], [['a.b', 'y']]);
});
