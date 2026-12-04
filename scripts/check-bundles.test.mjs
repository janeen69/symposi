import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function run(attendeeJs, manageJs) {
  const dist = mkdtempSync(join(tmpdir(), 'bundles-'));
  for (const [app, js] of [['attendee', attendeeJs], ['manage', manageJs]]) {
    mkdirSync(join(dist, 'apps', app, 'browser'), { recursive: true });
    writeFileSync(join(dist, 'apps', app, 'browser', 'main.js'), js);
  }
  return spawnSync(process.execPath, ['scripts/check-bundles.mjs'], { env: { ...process.env, BUNDLES_DIST: dist }, encoding: 'utf8' });
}

test('Dexie in the attendee bundle is fine', () => {
  assert.equal(run('class Dexie{}; indexedDB.open("symposi-cache")', 'console.log(1)').status, 0);
});

test('Dexie in the manage bundle fails the check', () => {
  const r = run('console.log(1)', 'class Dexie{}');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /manage.*offline cache/s);
});
