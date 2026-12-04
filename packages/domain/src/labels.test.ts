import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AUTH_LABELS, LABEL_DEFAULTS, LABEL_KEY_MAX_LENGTH, LABEL_KEY_PATTERN, LABEL_KEYS, LABEL_VALUE_MAX_LENGTH,
  ATTENDEE_LABEL_KEYS, LABELS_ERROR_LABELS, MANAGE_LABELS, SCHEDULE_LABELS, isLabelKey, isOrganiserLabelKey, labelParams, paramsOf, registryIssues, validateLabelOverride,
} from './index';

// ------------------------------------------------------------------------- registry

// A pinned copy: changing an existing key or its default must be a visible, deliberate edit.
const PINNED_AUTH = {
  'auth.error.generic': 'Something went wrong. Please try again.',
  'auth.error.not_signed_in': 'You need to sign in to continue.',
  'auth.error.email_invalid': 'Enter a valid email address.',
  'auth.error.code_invalid': 'That code is not valid or has expired. Check it and try again.',
  'auth.error.code_expired': 'That code has expired. Request a new one.',
  'auth.error.too_many_requests': 'Too many requests. Please wait a minute and try again.',
  'auth.error.too_many_attempts': 'Too many wrong attempts. Request a new code.',
  'auth.error.email_send_failed': 'We could not send the email. Please try again shortly.',
  'auth.error.mfa_code_invalid': 'That authenticator code is not valid. Try again.',
  'auth.mfa.challenge_required': 'Enter the code from your authenticator app to continue.',
  'auth.mfa.enrol_required': 'Set up an authenticator app to manage events.',
};

test('every existing auth key is in the registry with its existing default', () => {
  for (const [key, text] of Object.entries(PINNED_AUTH)) {
    assert.ok(isLabelKey(key), `${key} is registered`);
    assert.equal(LABEL_DEFAULTS[key as keyof typeof LABEL_DEFAULTS], text, `${key} keeps its default`);
  }
  assert.deepEqual(Object.keys(AUTH_LABELS).sort(), Object.keys(PINNED_AUTH).sort(), 'no auth key was added or removed unnoticed');
});

test('the label system has its own keys, all with defaults', () => {
  for (const key of Object.keys(LABELS_ERROR_LABELS)) assert.ok(key.startsWith('labels.error.') && isLabelKey(key));
  for (const reason of ['unknown_key', 'empty', 'too_long', 'control_chars', 'bad_placeholder', 'not_allowed', 'generic']) {
    assert.ok(isLabelKey(`labels.error.${reason}`), `labels.error.${reason} exists`);
  }
});

test('the real registry passes its own self-check', () => {
  assert.deepEqual(registryIssues(LABEL_DEFAULTS), []);
  assert.ok(LABEL_KEYS.length >= 18);
});

test('the self-check catches malformed keys, prefix clashes, blank defaults and over-long keys', () => {
  assert.match(registryIssues({ 'Home.Title': 'x' })[0], /malformed key/);
  assert.match(registryIssues({ home: 'x' })[0], /malformed key/);
  assert.match(registryIssues({ 'home..title': 'x' })[0], /malformed key/);
  assert.match(registryIssues({ 'home.title': 'x', 'home.title.short': 'y' }).join(), /home\.title is a prefix of home\.title\.short/);
  assert.match(registryIssues({ 'home.title': '   ' })[0], /blank default/);
  assert.match(registryIssues({ ['a'.repeat(60) + '.' + 'b'.repeat(60)]: 'x' })[0], /malformed key/);
  assert.deepEqual(registryIssues({ 'home.title': 'x', 'home.subtitle': 'y', 'home.title_short': 'z' }), [], 'siblings and look-alike names are fine');
});

test('the key pattern accepts the documented shape only', () => {
  for (const ok of ['auth.error.generic', 'home.title', 'a.b', 'agenda.empty_state.title', 'x1.y_2']) assert.match(ok, LABEL_KEY_PATTERN);
  for (const bad of ['', 'home', 'Home.title', 'home.Title', 'home .title', 'home.title.', '.home.title', 'home..title', '1home.title', 'home.1title']) {
    assert.doesNotMatch(bad, LABEL_KEY_PATTERN, `"${bad}" must not match`);
  }
});

// ------------------------------------------------------------- override validation

const fake = { 'home.welcome': 'Welcome, {{ name }}! You have {{count}} sessions.', 'home.plain': 'Hello' };

test('a value using only the default’s parameters is valid', () => {
  assert.deepEqual(validateLabelOverride('home.welcome', 'Hi {{name}}, {{count}} sessions today', fake), { ok: true });
  assert.deepEqual(validateLabelOverride('home.plain', 'Hello there', fake), { ok: true });
});

test('a parameter that is not in the default is rejected and named', () => {
  assert.deepEqual(validateLabelOverride('home.welcome', 'Hi {{unknown}}', fake), { ok: false, reason: 'bad_placeholder', detail: 'unknown' });
  assert.equal(validateLabelOverride('home.plain', 'Hi {{name}}', fake).ok, false, 'a default with no parameters allows none');
});

test('a parameter may be dropped', () => {
  assert.deepEqual(validateLabelOverride('home.welcome', 'Welcome!', fake), { ok: true });
  assert.deepEqual(validateLabelOverride('home.welcome', 'Hi {{name}}', fake), { ok: true });
});

test('an unregistered key is rejected', () => {
  assert.deepEqual(validateLabelOverride('home.nope', 'x', fake), { ok: false, reason: 'unknown_key' });
  assert.deepEqual(validateLabelOverride('home.nope', 'x'), { ok: false, reason: 'unknown_key' }, 'also against the real registry');
  assert.deepEqual(validateLabelOverride('constructor', 'x', fake), { ok: false, reason: 'unknown_key' }, 'inherited object properties are not keys');
  assert.deepEqual(validateLabelOverride('__proto__', 'x', fake), { ok: false, reason: 'unknown_key' });
});

test('blank values are rejected, including whitespace of every kind', () => {
  for (const blank of ['', ' ', '   ', '\n', '\t', ' \n \t ', ' ']) {
    assert.deepEqual(validateLabelOverride('home.plain', blank, fake), { ok: false, reason: 'empty' }, JSON.stringify(blank));
  }
});

test('the 2000 character limit: 2000 is accepted, 2001 is not, and characters are counted like the database', () => {
  assert.equal(LABEL_VALUE_MAX_LENGTH, 2000);
  assert.deepEqual(validateLabelOverride('home.plain', 'x'.repeat(2000), fake), { ok: true });
  assert.deepEqual(validateLabelOverride('home.plain', 'x'.repeat(2001), fake), { ok: false, reason: 'too_long' });
  assert.deepEqual(validateLabelOverride('home.plain', '😀'.repeat(2000), fake), { ok: true }, '2000 emoji are 2000 characters, not 4000');
  assert.deepEqual(validateLabelOverride('home.plain', '😀'.repeat(2001), fake), { ok: false, reason: 'too_long' });
});

test('control characters are rejected but tabs and line breaks are allowed', () => {
  for (const bad of ['a\u0000b', 'a\u0007b', 'a\u001bb', 'a\u007fb']) {
    assert.deepEqual(validateLabelOverride('home.plain', bad, fake), { ok: false, reason: 'control_chars' }, JSON.stringify(bad));
  }
  assert.deepEqual(validateLabelOverride('home.plain', 'line one\nline two\r\n\tindented', fake), { ok: true });
});

test('markup is not rejected: it is stored and rendered as text', () => {
  assert.deepEqual(validateLabelOverride('home.plain', '<b>bold</b> & <script>alert(1)</script>', fake), { ok: true });
});

test('placeholder parsing: names, spacing, duplicates', () => {
  assert.deepEqual(paramsOf('a {{x}} b {{ y }} c {{x}}'), ['x', 'y']);
  assert.deepEqual(paramsOf('no params, braces { } {{ 1bad }} {x}'), []);
  assert.deepEqual(labelParams('auth.error.generic'), [], 'current defaults have no parameters');
});

// ---------------------------------------------------- the database CHECK stays in step

test('the key pattern and limits match the event_labels CHECK constraints in the migrations', () => {
  const dir = join(__dirname, '../../../supabase/migrations');
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const keyCheck = sql.match(/CONSTRAINT "event_labels_key_check" CHECK \(([^\n]*)\)/);
  assert.ok(keyCheck, 'event_labels_key_check is in the migrations');
  assert.ok(keyCheck[1].includes(`'${LABEL_KEY_PATTERN.source}'`), 'the SQL regex equals LABEL_KEY_PATTERN');
  assert.ok(keyCheck[1].includes(`<= ${LABEL_KEY_MAX_LENGTH}`), 'the key length limit matches');
  const valueCheck = sql.match(/CONSTRAINT "event_labels_value_check" CHECK \(([^\n]*)\)/);
  assert.ok(valueCheck, 'event_labels_value_check is in the migrations');
  assert.ok(valueCheck[1].includes(`<= ${LABEL_VALUE_MAX_LENGTH}`), 'the value length limit matches');
});

test('the organiser screens have registered labels with non-blank defaults and usable placeholders', () => {
  for (const [key, text] of Object.entries(MANAGE_LABELS)) {
    assert.ok(isLabelKey(key), `${key} is in the registry`);
    assert.ok(/\S/.test(text), key);
    assert.equal(LABEL_DEFAULTS[key as keyof typeof LABEL_DEFAULTS], text);
  }
  assert.deepEqual(labelParams('manage.common.characters'), ['count', 'max']);
  assert.deepEqual(labelParams('manage.overview.published_of'), ['published', 'total']);
  assert.deepEqual(labelParams('manage.faq.delete_group_body'), ['count']);
});

test('the Wording list leaves out the organiser’s own keys and keeps the attendee-facing ones', () => {
  for (const k of ['manage.nav.faq', 'manage.common.save', 'shell.manage.menu', 'shell.manage.read_only', 'faq.manage.group_hidden', 'content.error.generic', 'labels.error.not_allowed']) {
    assert.equal(isOrganiserLabelKey(k), true, k);
    assert.ok(!ATTENDEE_LABEL_KEYS.includes(k as never), k);
  }
  for (const k of ['faq.title', 'venues.title', 'home.intro', 'nav.home', 'shell.signout', 'shell.error.generic', 'pages.not_found']) {
    assert.equal(isOrganiserLabelKey(k), false, k);
    assert.ok(ATTENDEE_LABEL_KEYS.includes(k as never), k);
  }
});

test('a key with a manage segment is never offered for rewording, however it is named', () => {
  assert.ok(ATTENDEE_LABEL_KEYS.every((k) => !k.split('.').includes('manage')));
  assert.ok(ATTENDEE_LABEL_KEYS.length > 0 && ATTENDEE_LABEL_KEYS.length < LABEL_KEYS.length);
});

test('the schedule labels are attendee-facing; the organiser schedule labels are not offered for rewording', () => {
  for (const k of Object.keys(SCHEDULE_LABELS)) {
    assert.ok(isLabelKey(k), k);
    assert.equal(isOrganiserLabelKey(k), false, k);
    assert.ok(ATTENDEE_LABEL_KEYS.includes(k as never), k);
  }
  for (const k of ['manage.nav.sessions', 'manage.nav.speakers', 'manage.nav.lists', 'manage.sessions.title', 'manage.speakers.delete_body', 'manage.lists.delete_body', 'content.error.bad_time']) {
    assert.ok(isLabelKey(k), k);
    assert.ok(!ATTENDEE_LABEL_KEYS.includes(k as never), k);
  }
  for (const k of ['schedule.bookmark.add', 'schedule.bookmark.remove', 'schedule.bookmark.pending', 'schedule.mine', 'schedule.mine_empty']) assert.ok(k in SCHEDULE_LABELS, k);
  assert.deepEqual(labelParams('schedule.time_zone'), ['timezone']);
  assert.deepEqual(labelParams('schedule.session.time'), ['start', 'end']);
  assert.deepEqual(labelParams('manage.speakers.delete_body'), ['count']);
  assert.deepEqual(labelParams('manage.lists.delete_body'), ['count']);
  assert.deepEqual(labelParams('manage.sessions.time_zone'), ['timezone']);
});
