import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventLabelResolver } from './resolver';

const defaults = { 'home.title': 'Welcome', 'home.greeting': 'Hello, {{name}}', 'agenda.empty': 'Nothing yet' };
const row = (eventId: string, key: string, value: string) => ({ eventId, key, value });

test('an override wins over the default', () => {
  const r = createEventLabelResolver('e1', [row('e1', 'home.title', 'Welcome to the Summit')], defaults);
  assert.equal(r.t('home.title'), 'Welcome to the Summit');
});

test('without an override the English default is returned', () => {
  const r = createEventLabelResolver('e1', [row('e1', 'home.title', 'X')], defaults);
  assert.equal(r.t('agenda.empty'), 'Nothing yet');
  assert.equal(createEventLabelResolver('e1', undefined, defaults).t('home.title'), 'Welcome');
});

test('a key that is neither registered nor overridden resolves to the key itself', () => {
  const r = createEventLabelResolver('e1', [], defaults);
  assert.equal(r.t('nowhere.at.all'), 'nowhere.at.all');
  assert.equal(r.t('constructor'), 'constructor', 'inherited object properties are not labels');
  assert.equal(r.t('toString'), 'toString');
});

test('an override for a key this app does not know is ignored without failing', () => {
  const r = createEventLabelResolver('e1', [row('e1', 'future.feature.title', 'From a newer app'), row('e1', 'home.title', 'Mine')], defaults);
  assert.equal(r.t('home.title'), 'Mine');
  assert.equal(r.t('future.feature.title'), 'future.feature.title', 'not resolved from an unregistered override');
});

test('rows that belong to another event are ignored', () => {
  const r = createEventLabelResolver('e1', [row('e2', 'home.title', 'WRONG EVENT'), row('e1', 'agenda.empty', 'Right event')], defaults);
  assert.equal(r.t('home.title'), 'Welcome');
  assert.equal(r.t('agenda.empty'), 'Right event');
});

test('two events with different wording for the same key never mix', () => {
  const rows = [row('e1', 'home.title', 'Summit'), row('e2', 'home.title', 'Forum')];
  const a = createEventLabelResolver('e1', rows, defaults);
  const b = createEventLabelResolver('e2', rows, defaults);
  assert.equal(a.t('home.title'), 'Summit');
  assert.equal(b.t('home.title'), 'Forum');
  assert.equal(createEventLabelResolver('e3', rows, defaults).t('home.title'), 'Welcome');
});

test('parameters are interpolated in overrides and defaults, and missing ones stay visible', () => {
  const r = createEventLabelResolver('e1', [row('e1', 'home.greeting', 'Hi {{name}}, enjoy')], defaults);
  assert.equal(r.t('home.greeting', { name: 'Ada' }), 'Hi Ada, enjoy');
  assert.equal(r.t('home.greeting'), 'Hi {{name}}, enjoy');
  assert.equal(createEventLabelResolver('e1', [], defaults).t('home.greeting', { name: 'Ada' }), 'Hello, Ada');
});

test('markup in an override comes back literally', () => {
  const r = createEventLabelResolver('e1', [row('e1', 'home.title', '<b>bold</b><script>alert(1)</script>')], defaults);
  assert.equal(r.t('home.title'), '<b>bold</b><script>alert(1)</script>');
});

test('overrides that no longer validate are ignored rather than shown', () => {
  const r = createEventLabelResolver('e1', [
    row('e1', 'home.title', 'has {{unknown}} placeholder'),
    row('e1', 'agenda.empty', 'control\u0000char'),
    row('e1', 'home.greeting', '   '),
  ], defaults);
  assert.equal(r.t('home.title'), 'Welcome');
  assert.equal(r.t('agenda.empty'), 'Nothing yet');
  assert.equal(r.t('home.greeting', { name: 'A' }), 'Hello, A');
});

test('resolution never throws', () => {
  const r = createEventLabelResolver('e1', [], defaults);
  assert.doesNotThrow(() => r.t('', { a: Symbol('s') }));
  assert.doesNotThrow(() => r.t('home.greeting', { name: { toString() { throw new Error('boom'); } } }));
});

test('with the real registry: a default resolves and is non-empty', () => {
  const r = createEventLabelResolver('e1');
  assert.equal(r.t('auth.error.generic'), 'Something went wrong. Please try again.');
});
