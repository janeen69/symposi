import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ATTENDEE_LABEL_KEYS, FEEDBACK_CODE_ALPHABET, FEEDBACK_CODE_LENGTH, FEEDBACK_LIMITS, LABEL_DEFAULTS, feedbackCodeMatches, feedbackState, feedbackWindow, isOrganiserLabelKey,
  normaliseFeedbackCode, validateFeedback,
} from './index';

const session = { startAt: '2027-05-01T09:00:00Z', endAt: '2027-05-01T10:00:00Z', feedbackCode: 'K7M2P' };
const event = { feedbackWindowHours: 24 };
const at = (iso: string) => Date.parse(iso);

test('the code alphabet has no look-alikes and the length is five', () => {
  for (const c of 'ILO01') assert.ok(!FEEDBACK_CODE_ALPHABET.includes(c), c);
  assert.equal(FEEDBACK_CODE_LENGTH, 5);
  assert.equal(new Set(FEEDBACK_CODE_ALPHABET).size, FEEDBACK_CODE_ALPHABET.length);
});

test('the database code generator uses the same alphabet and length', () => {
  const sql = readFileSync(join(__dirname, '../../../supabase/migrations/0024_feedback_code_generator.sql'), 'utf8');
  assert.ok(sql.includes(`'${FEEDBACK_CODE_ALPHABET}'`));
  assert.ok(sql.includes(`FOR i IN 0..${FEEDBACK_CODE_LENGTH - 1} LOOP`));
});

test('codes compare ignoring case, spaces and hyphens, and an empty or missing code never matches', () => {
  assert.equal(normaliseFeedbackCode(' k7-m2 p '), 'K7M2P');
  assert.ok(feedbackCodeMatches('k7m2p', 'K7M2P'));
  assert.ok(feedbackCodeMatches('K7 M2-P', 'k7m2p'));
  assert.ok(!feedbackCodeMatches('K7M2Q', 'K7M2P'));
  assert.ok(!feedbackCodeMatches('', ''));
  assert.ok(!feedbackCodeMatches('   ', '   '));
  assert.ok(!feedbackCodeMatches('K7M2P', null));
  assert.ok(!feedbackCodeMatches('K7M2P', undefined));
});

test('the window runs from the start to the end plus the event window', () => {
  assert.deepEqual(feedbackWindow(session, event), { opensAt: at('2027-05-01T09:00:00Z'), closesAt: at('2027-05-02T10:00:00Z') });
  assert.equal(feedbackWindow(session, { feedbackWindowHours: 0 }).closesAt, at('2027-05-01T10:00:00Z'));
});

test('states without own feedback: not open, needs the code, closed', () => {
  assert.equal(feedbackState(at('2027-05-01T08:59:59Z'), session, event, false), 'not_open');
  assert.equal(feedbackState(at('2027-05-01T09:00:00Z'), session, event, false), 'needs_code');
  assert.equal(feedbackState(at('2027-05-01T10:30:00Z'), session, event, false), 'needs_code');
  assert.equal(feedbackState(at('2027-05-02T10:00:00Z'), session, event, false), 'needs_code');
  assert.equal(feedbackState(at('2027-05-02T10:00:01Z'), session, event, false), 'closed');
});

test('a window of 0 closes at the end of the session', () => {
  const zero = { feedbackWindowHours: 0 };
  assert.equal(feedbackState(at('2027-05-01T10:00:00Z'), session, zero, false), 'needs_code');
  assert.equal(feedbackState(at('2027-05-01T10:00:01Z'), session, zero, false), 'closed');
});

test('states with own feedback: edit while open, read-only after, and nothing before the start', () => {
  assert.equal(feedbackState(at('2027-05-01T12:00:00Z'), session, event, true), 'open_with_row');
  assert.equal(feedbackState(at('2027-05-03T00:00:00Z'), session, event, true), 'closed_with_row');
  assert.equal(feedbackState(at('2027-04-30T00:00:00Z'), session, event, true), 'not_open');
});

test('a session whose code is not cached asks for a refresh, but an existing row still opens', () => {
  const noCode = { ...session, feedbackCode: undefined };
  assert.equal(feedbackState(at('2027-05-01T12:00:00Z'), noCode, event, false), 'no_code_cached');
  assert.equal(feedbackState(at('2027-05-01T12:00:00Z'), { ...session, feedbackCode: '' }, event, false), 'no_code_cached');
  assert.equal(feedbackState(at('2027-05-01T12:00:00Z'), noCode, event, true), 'open_with_row');
});

test('an event cached before the setting existed uses the default window', () => {
  assert.equal(feedbackWindow(session, {}).closesAt, at('2027-05-02T10:00:00Z'));
  assert.equal(feedbackWindow(session, { feedbackWindowHours: null }).closesAt, at('2027-05-02T10:00:00Z'));
  assert.equal(feedbackState(at('2027-05-02T09:00:00Z'), session, {}, false), 'needs_code');
});

test('unreadable times offer nothing', () => {
  assert.equal(feedbackState(at('2027-05-01T12:00:00Z'), { ...session, startAt: 'nope' }, event, false), 'not_open');
});

test('the state does not depend on the zone the device or the event is in (instants only)', () => {
  const offsetForm = { ...session, startAt: '2027-05-01T11:00:00+02:00', endAt: '2027-05-01T12:00:00+02:00' };
  for (const iso of ['2027-05-01T08:59:59Z', '2027-05-01T09:00:00Z', '2027-05-02T10:00:01Z']) {
    assert.equal(feedbackState(at(iso), offsetForm, event, false), feedbackState(at(iso), session, event, false));
  }
});

test('feedback input: rating 1 to 5 required, comment optional but not blank, and limited', () => {
  assert.deepEqual(validateFeedback({ rating: 3 }), { ok: true });
  assert.deepEqual(validateFeedback({ rating: 5, comment: 'Great' }), { ok: true });
  assert.deepEqual(validateFeedback({ rating: 5, comment: null }), { ok: true });
  assert.deepEqual(validateFeedback({ rating: null }), { ok: false, field: 'rating', reason: 'required' });
  assert.deepEqual(validateFeedback({ rating: undefined }), { ok: false, field: 'rating', reason: 'required' });
  for (const bad of [0, 6, 2.5, '3', NaN]) assert.deepEqual(validateFeedback({ rating: bad }), { ok: false, field: 'rating', reason: 'out_of_range' });
  assert.deepEqual(validateFeedback({ rating: 3, comment: '   ' }), { ok: false, field: 'comment', reason: 'empty' });
  assert.deepEqual(validateFeedback({ rating: 3, comment: 'x'.repeat(FEEDBACK_LIMITS.comment) }), { ok: true });
  assert.deepEqual(validateFeedback({ rating: 3, comment: 'x'.repeat(FEEDBACK_LIMITS.comment + 1) }), { ok: false, field: 'comment', reason: 'too_long' });
});

test('feedback labels: attendee keys are rewordable, organiser ones are not', () => {
  const keys = Object.keys(LABEL_DEFAULTS).filter((k) => k.startsWith('feedback.'));
  assert.ok(keys.length > 20);
  for (const k of keys) assert.equal(isOrganiserLabelKey(k), k.includes('.manage.'), k);
  assert.ok(ATTENDEE_LABEL_KEYS.includes('feedback.open' as never));
  assert.ok(!ATTENDEE_LABEL_KEYS.includes('feedback.manage.none' as never));
  assert.ok(isOrganiserLabelKey('manage.nav.feedback'));
});
