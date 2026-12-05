import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  ATTENDEE_LABEL_KEYS, LABEL_DEFAULTS, POLL_ATTENDEE_STATUSES, POLL_LIMITS, POLL_RESULTS_VISIBILITIES, POLL_STATUSES, comparePollsByOpening,
  isOrganiserLabelKey, pollAcceptsVote, pollIsClosed, pollOpensAt, pollResultsPolicy, pollState, validatePollInput, type PollTimes,
} from './index';

const at = (iso: string) => Date.parse(iso);
const published: PollTimes = { status: 'published', publishedAt: '2027-05-01T09:00:00Z' };

test('a poll opens at its start time, or when it was first published', () => {
  assert.equal(pollOpensAt({ ...published, startAt: '2027-05-02T09:00:00Z' }), at('2027-05-02T09:00:00Z'));
  assert.equal(pollOpensAt(published), at('2027-05-01T09:00:00Z'));
  assert.equal(pollOpensAt({ status: 'draft' }), null);
  assert.equal(pollOpensAt({ status: 'published', startAt: 'not a date', publishedAt: 'nope' }), null);
});

test('the state follows the start, the end and the status, at the boundaries', () => {
  const p: PollTimes = { ...published, startAt: '2027-05-02T09:00:00Z', endAt: '2027-05-03T09:00:00Z' };
  assert.equal(pollState(at('2027-05-02T08:59:59Z'), p, false), 'not_open');
  assert.equal(pollState(at('2027-05-02T09:00:00Z'), p, false), 'open', 'open from the start');
  assert.equal(pollState(at('2027-05-03T08:59:59Z'), p, true), 'open_voted');
  assert.equal(pollState(at('2027-05-03T09:00:00Z'), p, false), 'closed', 'closed from the end time');
  assert.equal(pollState(at('2027-05-03T09:00:00Z'), p, true), 'closed_voted');
  assert.equal(pollState(at('2027-05-02T10:00:00Z'), { ...p, status: 'ended' }, false), 'closed', 'ended by hand closes it before its end time');
  assert.equal(pollState(at('2027-05-01T00:00:00Z'), { ...p, status: 'ended' }, true), 'closed_voted', 'even before its start');
});

test('a draft or an archived poll is unavailable to attendees whatever the clock says', () => {
  for (const status of ['draft', 'archived'] as const) assert.equal(pollState(at('2030-01-01T00:00:00Z'), { ...published, status }, true), 'unavailable');
});

test('a reopened poll whose end time has passed stays closed until the end changes', () => {
  const reopened: PollTimes = { ...published, endAt: '2027-05-01T12:00:00Z' };
  assert.equal(pollState(at('2027-05-01T13:00:00Z'), reopened, false), 'closed');
  assert.equal(pollState(at('2027-05-01T13:00:00Z'), { ...reopened, endAt: null }, false), 'open');
  assert.equal(pollIsClosed(at('2027-05-01T11:00:00Z'), reopened), false);
});

test('a published poll with no readable times counts as open', () => {
  assert.equal(pollState(at('2027-05-01T00:00:00Z'), { status: 'published' }, false), 'open');
});

test('the results policy follows the rule and the state', () => {
  const now = at('2027-05-02T10:00:00Z');
  const open = (resultsVisibility: (typeof POLL_RESULTS_VISIBILITIES)[number], extra: Partial<PollTimes> = {}) => ({ ...published, resultsVisibility, ...extra });
  assert.equal(pollResultsPolicy(now, open('always'), false), 'show');
  assert.equal(pollResultsPolicy(now, open('never'), true), 'hidden_always');
  assert.equal(pollResultsPolicy(now, open('after_vote'), false), 'hidden_until_voted');
  assert.equal(pollResultsPolicy(now, open('after_vote'), true), 'show');
  assert.equal(pollResultsPolicy(now, open('after_close'), true), 'hidden_until_closed');
  assert.equal(pollResultsPolicy(now, open('after_close', { status: 'ended' }), false), 'show');
  assert.equal(pollResultsPolicy(now, open('after_close', { endAt: '2027-05-02T10:00:00Z' }), false), 'show', 'an end time that has passed closes it');
  assert.equal(pollResultsPolicy(now, open('always', { status: 'archived' }), true), 'hidden_always', 'nothing for an archived poll');
});

test('only an open poll takes a vote, and a voted one only where changes are allowed', () => {
  assert.equal(pollAcceptsVote('open', false), true);
  assert.equal(pollAcceptsVote('open_voted', false), false);
  assert.equal(pollAcceptsVote('open_voted', true), true);
  for (const s of ['not_open', 'closed', 'closed_voted', 'unavailable'] as const) assert.equal(pollAcceptsVote(s, true), false, s);
});

test('polls are ordered by when they open, then by creation', () => {
  const a = { ...published, startAt: '2027-05-03T09:00:00Z', createdAt: '1' };
  const b = { ...published, createdAt: '2' };
  const c = { status: 'published' as const, createdAt: '0' };
  assert.deepEqual([a, c, b].sort(comparePollsByOpening).map((p) => p.createdAt), ['2', '1', '0']);
});

test('input problems are reported by label key, in order', () => {
  const ok = { question: 'Which?', options: ['A', 'B'] };
  assert.equal(validatePollInput(ok), null);
  assert.equal(validatePollInput({ ...ok, question: '  ' }), 'polls.manage.error.question_required');
  assert.equal(validatePollInput({ ...ok, question: 'x'.repeat(POLL_LIMITS.question + 1) }), 'polls.manage.error.question_too_long');
  assert.equal(validatePollInput({ ...ok, options: ['A', ' '] }), 'polls.manage.error.option_required');
  assert.equal(validatePollInput({ ...ok, options: ['A', 'x'.repeat(POLL_LIMITS.option + 1)] }), 'polls.manage.error.option_too_long');
  assert.equal(validatePollInput({ ...ok, options: ['A'] }), 'polls.manage.error.options_min');
  assert.equal(validatePollInput({ ...ok, options: Array.from({ length: POLL_LIMITS.optionsMax + 1 }, (_, i) => `o${i}`) }), 'polls.manage.error.options_max');
  assert.equal(validatePollInput({ ...ok, startAt: '2027-05-02T09:00:00Z', endAt: '2027-05-02T09:00:00Z' }), 'polls.manage.error.end_before_start');
  assert.equal(validatePollInput({ ...ok, endAt: '2027-05-02T09:00:00Z' }), null, 'an end time alone is fine');
});

test('the constants match the migrations', () => {
  const tables = readFileSync(join(__dirname, '../../../supabase/migrations/0027_polls.sql'), 'utf8');
  const rules = readFileSync(join(__dirname, '../../../supabase/migrations/0028_polls_rules.sql'), 'utf8');
  assert.ok(tables.includes(`"status" in (${POLL_STATUSES.map((s) => `'${s}'`).join(', ')})`));
  assert.ok(tables.includes(`"results_visibility" in (${POLL_RESULTS_VISIBILITIES.map((s) => `'${s}'`).join(', ')})`));
  assert.ok(tables.includes(`char_length("polls"."question") <= ${POLL_LIMITS.question}`));
  assert.ok(tables.includes(`char_length("poll_options"."label") <= ${POLL_LIMITS.option}`));
  assert.ok(rules.includes(`>= ${POLL_LIMITS.optionsMax} THEN`));
  assert.ok(rules.includes(`< ${POLL_LIMITS.optionsMin} THEN`));
  for (const s of POLL_ATTENDEE_STATUSES) assert.ok(POLL_STATUSES.includes(s));
  assert.ok(LABEL_DEFAULTS['polls.manage.error.options_max'].includes(String(POLL_LIMITS.optionsMax)));
});

test('attendee wording is rewordable and organiser wording is not', () => {
  assert.ok(ATTENDEE_LABEL_KEYS.includes('polls.title'));
  assert.ok(ATTENDEE_LABEL_KEYS.includes('polls.needs_connection'));
  assert.ok(ATTENDEE_LABEL_KEYS.includes('polls.error.closed'));
  assert.ok(!ATTENDEE_LABEL_KEYS.includes('polls.manage.title' as never));
  assert.ok(!ATTENDEE_LABEL_KEYS.includes('manage.nav.polls' as never));
  assert.ok(isOrganiserLabelKey('polls.manage.error.save'));
});
