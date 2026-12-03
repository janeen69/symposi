import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { AUTH_LABELS, AUTH_LABEL_KEYS } from '@symposi/domain';
import { ERROR_CODE_LABELS, defaultLabel, toLabelKey } from './errors';

test('every mapped error code points at a defined label key with an English default', () => {
  for (const [code, key] of Object.entries(ERROR_CODE_LABELS)) {
    assert.ok(key in AUTH_LABELS, `error code ${code} maps to undefined key ${key}`);
    assert.ok(defaultLabel(key).length > 0);
  }
});

test('an unknown error falls back to the generic label, never to nothing', () => {
  assert.equal(toLabelKey({ code: 'something_new' }), 'auth.error.generic');
  assert.equal(toLabelKey(null), 'auth.error.generic');
  assert.equal(toLabelKey({ status: 429 }), 'auth.error.too_many_requests');
  assert.equal(toLabelKey({ error: 'auth.error.too_many_attempts' }), 'auth.error.too_many_attempts');
  assert.equal(toLabelKey({ error: 'auth.error.made_up' }), 'auth.error.generic', 'an unknown function key is not trusted');
});

// Spec drift guard: every `auth.*` key written in any spec (active, in-flight or archived)
// must exist in AUTH_LABELS, so a spec cannot promise a message the code cannot show.
function specFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? specFiles(p) : e.name === 'spec.md' ? [p] : [];
  });
}

test('every auth label key mentioned in a spec is defined', () => {
  const root = join(__dirname, '../../../openspec');
  const mentioned = new Set<string>();
  for (const file of specFiles(root)) {
    for (const m of readFileSync(file, 'utf8').matchAll(/`(auth\.[a-z_.]+)`/g)) mentioned.add(m[1]);
  }
  assert.ok(mentioned.size >= 6, 'expected the specs to mention several auth keys');
  for (const key of mentioned) assert.ok(AUTH_LABEL_KEYS.includes(key as never), `spec mentions ${key} but AUTH_LABELS does not define it`);
});
