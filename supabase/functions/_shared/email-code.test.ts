import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CODE_LENGTH, CODE_TTL_MS, MAX_ATTEMPTS, MAX_REQUESTS_PER_HOUR, MIN_INTERVAL_PER_ADDRESS_MS,
  challengeStatus, decideRequest, generateCode, hashCode, safeEqual,
} from './email-code';

const NOW = 1_800_000_000_000;

test('generated codes are six digits and look random', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const c = generateCode();
    assert.match(c, new RegExp(`^\\d{${CODE_LENGTH}}$`));
    seen.add(c);
  }
  assert.ok(seen.size > 490, 'codes should almost never repeat');
});

test('every digit value appears (no modulo bias holes)', () => {
  const digits = new Set(generateCode(400).split(''));
  assert.equal(digits.size, 10);
});

test('hash is deterministic and keyed by pepper, challenge id and code', async () => {
  const a = await hashCode('pepper', 'id-1', '123456');
  assert.equal(a, await hashCode('pepper', 'id-1', '123456'));
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await hashCode('other-pepper', 'id-1', '123456'), 'wrong pepper must not match');
  assert.notEqual(a, await hashCode('pepper', 'id-2', '123456'), 'a code is bound to its challenge');
  assert.notEqual(a, await hashCode('pepper', 'id-1', '123457'), 'wrong code must not match');
});

test('hashing without a pepper throws instead of hashing with an empty key', async () => {
  await assert.rejects(() => hashCode('', 'id', '123456'));
});

test('hash does not contain the code', async () => {
  assert.ok(!(await hashCode('pepper', 'id-1', '123456')).includes('123456'));
});

test('safeEqual', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
});

test('request limits: per-account hourly boundary', () => {
  const recent = (n: number) => Array.from({ length: n }, (_, i) => NOW - (i + 2) * 60_000 - 1);
  assert.deepEqual(decideRequest(NOW, recent(MAX_REQUESTS_PER_HOUR - 1), []), { allowed: true });
  assert.deepEqual(decideRequest(NOW, recent(MAX_REQUESTS_PER_HOUR), []), { allowed: false, reason: 'too_many_requests' });
});

test('request limits: requests older than an hour do not count', () => {
  const old = Array.from({ length: 10 }, () => NOW - 60 * 60 * 1000 - 1);
  assert.deepEqual(decideRequest(NOW, old, []), { allowed: true });
  const justInside = Array.from({ length: MAX_REQUESTS_PER_HOUR }, () => NOW - 60 * 60 * 1000 + 1);
  assert.equal(decideRequest(NOW, justInside, []).allowed, false);
});

test('request limits: one per address per minute', () => {
  assert.equal(decideRequest(NOW, [NOW - 1], [NOW - (MIN_INTERVAL_PER_ADDRESS_MS - 1)]).allowed, false);
  assert.equal(decideRequest(NOW, [NOW - 1], [NOW - MIN_INTERVAL_PER_ADDRESS_MS]).allowed, true);
});

const open = { attempts: 0, expiresAt: NOW + CODE_TTL_MS, consumedAt: null, voidedAt: null };

test('challenge status: open, then each way it stops being usable', () => {
  assert.equal(challengeStatus(NOW, open), 'open');
  assert.equal(challengeStatus(NOW, { ...open, consumedAt: NOW - 1 }), 'consumed');
  assert.equal(challengeStatus(NOW, { ...open, voidedAt: NOW - 1 }), 'voided');
  assert.equal(challengeStatus(NOW, { ...open, expiresAt: NOW }), 'expired', 'expiry is exclusive at the boundary');
  assert.equal(challengeStatus(NOW, { ...open, expiresAt: NOW + 1 }), 'open');
  assert.equal(challengeStatus(NOW, { ...open, attempts: MAX_ATTEMPTS - 1 }), 'open');
  assert.equal(challengeStatus(NOW, { ...open, attempts: MAX_ATTEMPTS }), 'locked');
});

test('challenge status precedence: a consumed challenge stays consumed even if expired or locked', () => {
  assert.equal(challengeStatus(NOW, { attempts: 5, expiresAt: NOW - 1, consumedAt: NOW - 5, voidedAt: null }), 'consumed');
});

test('limits match the spec (specs/identity/email-verification)', () => {
  assert.equal(CODE_LENGTH, 6);
  assert.equal(CODE_TTL_MS, 10 * 60 * 1000);
  assert.equal(MAX_ATTEMPTS, 5);
  assert.equal(MAX_REQUESTS_PER_HOUR, 5);
  assert.equal(MIN_INTERVAL_PER_ADDRESS_MS, 60 * 1000);
});
