import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interpolate } from './interpolate';

test('replaces a parameter with the supplied value', () => {
  assert.equal(interpolate('Hello, {{name}}!', { name: 'Ada' }), 'Hello, Ada!');
  assert.equal(interpolate('{{a}} and {{b}}', { a: 1, b: true }), '1 and true');
  assert.equal(interpolate('Hello, {{ name }}!', { name: 'Ada' }), 'Hello, Ada!', 'spacing inside the braces is allowed');
  assert.equal(interpolate('{{n}} {{n}}', { n: 'x' }), 'x x', 'every occurrence is replaced');
});

test('a placeholder with no supplied value stays visible, exactly as written', () => {
  assert.equal(interpolate('Hello, {{name}}!', {}), 'Hello, {{name}}!');
  assert.equal(interpolate('Hello, {{ name }}!', {}), 'Hello, {{ name }}!');
  assert.equal(interpolate('Hello, {{name}}!'), 'Hello, {{name}}!');
  assert.equal(interpolate('Hello, {{name}}!', { name: undefined }), 'Hello, {{name}}!');
  assert.equal(interpolate('Hello, {{name}}!', { name: null }), 'Hello, {{name}}!');
  assert.equal(interpolate('a {{x}} b {{y}}', { x: '1' }), 'a 1 b {{y}}', 'only the missing one stays');
});

test('values are inserted literally and never expanded again', () => {
  assert.equal(interpolate('{{a}}', { a: '{{b}}', b: 'LEAK' }), '{{b}}');
  assert.equal(interpolate('{{a}} {{b}}', { a: '{{b}}', b: 'B' }), '{{b}} B');
});

test('replacement patterns inside a value are not special', () => {
  assert.equal(interpolate('{{a}}', { a: '$& $1 $$ $`' }), '$& $1 $$ $`');
});

test('markup in a value or in the template is left untouched', () => {
  assert.equal(interpolate('<b>{{a}}</b>', { a: '<script>alert(1)</script>' }), '<b><script>alert(1)</script></b>');
});

test('only own properties are parameters', () => {
  assert.equal(interpolate('{{toString}} {{constructor}} {{hasOwnProperty}}', {}), '{{toString}} {{constructor}} {{hasOwnProperty}}');
});

test('never throws, even for values that cannot be converted', () => {
  const hostile = { toString() { throw new Error('boom'); } };
  assert.equal(interpolate('x {{a}} y', { a: hostile }), 'x {{a}} y');
  assert.doesNotThrow(() => interpolate('x {{a}}', { a: Symbol('s') }));
});

test('text without placeholders, and non-placeholder braces, are unchanged', () => {
  assert.equal(interpolate('plain', { a: 'x' }), 'plain');
  assert.equal(interpolate('{ a } {a} {{1bad}} {{}} {{ }}', { a: 'x' }), '{ a } {a} {{1bad}} {{}} {{ }}');
});
