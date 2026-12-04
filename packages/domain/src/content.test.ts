import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  CONTENT_FIELDS, CONTENT_LABELS, CONTENT_LIMITS, LABEL_DEFAULTS, SLUG_PATTERN, charLength, isLabelKey, labelParams,
  validateContentFields, validateMarkdownSource, validatePlainText, validateSlug, type ContentKind, type TextProblem,
} from './index';

const fail = (reason: TextProblem) => ({ ok: false, reason });
const ok = { ok: true };

// -------------------------------------------------------------------- plain text, one line

test('single-line text: valid, blank, and each kind of whitespace-only value', () => {
  assert.deepEqual(validatePlainText('In-Person', 120), ok);
  for (const blank of ['', ' ', '   ', '\t', ' ', '   ']) assert.deepEqual(validatePlainText(blank, 120), fail('empty'), JSON.stringify(blank));
});

test('the length limit is counted in characters, not UTF-16 units, at the exact boundary', () => {
  assert.deepEqual(validatePlainText('x'.repeat(120), 120), ok);
  assert.deepEqual(validatePlainText('x'.repeat(121), 120), fail('too_long'));
  assert.deepEqual(validatePlainText('😀'.repeat(120), 120), ok, '120 emoji are 120 characters');
  assert.deepEqual(validatePlainText('😀'.repeat(121), 120), fail('too_long'));
  assert.equal(charLength('a😀b'), 3);
});

test('single-line text rejects line breaks and every control character, including tab', () => {
  for (const nl of ['a\nb', 'a\rb', 'a\r\nb']) assert.deepEqual(validatePlainText(nl, 120), fail('line_breaks'), JSON.stringify(nl));
  for (const bad of ['a\u0000b', 'a\u0007b', 'a\tb', 'a\u001bb', 'a\u007fb']) assert.deepEqual(validatePlainText(bad, 120), fail('control_chars'), JSON.stringify(bad));
});

test('markup characters are fine: text is shown as text', () => {
  assert.deepEqual(validatePlainText('<b>Bold</b> & "quotes"', 120), ok);
});

// ---------------------------------------------------------------- plain text, multi-line

test('multi-line text keeps line breaks and tabs but rejects other control characters', () => {
  assert.deepEqual(validatePlainText('450 Example Street\nChicago\r\n\tFloor 2', 500, { multiline: true }), ok);
  for (const bad of ['a\u0000b', 'a\u0007b', 'a\u001bb', 'a\u007fb']) assert.deepEqual(validatePlainText(bad, 500, { multiline: true }), fail('control_chars'), JSON.stringify(bad));
  assert.deepEqual(validatePlainText('x'.repeat(500), 500, { multiline: true }), ok);
  assert.deepEqual(validatePlainText('x'.repeat(501), 500, { multiline: true }), fail('too_long'));
  assert.deepEqual(validatePlainText(' \n\t ', 500, { multiline: true }), fail('empty'));
});

// ------------------------------------------------------------------------ Markdown source

test('Markdown source: HTML-looking text is accepted, control characters and size are not', () => {
  assert.deepEqual(validateMarkdownSource('<b>bold</b> <script>alert(1)</script> **real bold**\n\n- item', 10000), ok);
  assert.deepEqual(validateMarkdownSource('a\u0000b', 10000), fail('control_chars'));
  assert.deepEqual(validateMarkdownSource('a\u001bb', 10000), fail('control_chars'));
  assert.deepEqual(validateMarkdownSource('x'.repeat(10000), 10000), ok);
  assert.deepEqual(validateMarkdownSource('x'.repeat(10001), 10000), fail('too_long'));
  assert.deepEqual(validateMarkdownSource('  \n  ', 10000), fail('empty'));
});

// ------------------------------------------------------------------------------- slugs

test('valid slugs', () => {
  for (const slug of ['about', 'wi-fi', 'day-2-info', '2027', 'a', 'a'.repeat(60)]) assert.deepEqual(validateSlug(slug), ok, slug);
});

test('invalid slugs, matching the cases the database tests reject', () => {
  const bad = ['About Us', 'ABOUT', 'About', '-about', 'about-', 'a--b', 'about_us', '', 'a'.repeat(61), 'café', 'about\n', ' about', 'about ', 'a/b', 'a.b'];
  for (const slug of bad) assert.deepEqual(validateSlug(slug), fail('bad_slug'), JSON.stringify(slug));
});

test('the slug pattern has no backslashes (it must survive a template literal)', () => {
  assert.ok(!SLUG_PATTERN.source.includes('\\'));
});

// ------------------------------------------------------------------------ field sets

test('create: required fields must be present, optional ones may be omitted or null', () => {
  assert.deepEqual(validateContentFields('faq_group', {}), { ok: false, field: 'title', reason: 'empty' });
  assert.deepEqual(validateContentFields('faq_group', { title: 'General' }), ok);
  assert.deepEqual(validateContentFields('venue', { name: 'Main Hall' }), ok, 'name only');
  assert.deepEqual(validateContentFields('venue', { name: 'Main Hall', address: null, notesMd: null }), ok);
  assert.deepEqual(validateContentFields('venue', { name: null }), { ok: false, field: 'name', reason: 'empty' });
  assert.deepEqual(validateContentFields('venue', { name: 'V', address: '   ' }), { ok: false, field: 'address', reason: 'empty' }, 'a blank optional value is invalid; leave it out');
  assert.deepEqual(validateContentFields('info_page', { slug: 'about', title: 'About' }), { ok: false, field: 'bodyMd', reason: 'empty' });
  assert.deepEqual(validateContentFields('faq_entry', { question: 'Q', answerMd: 'A' }), ok);
});

test('update: only the supplied fields are checked', () => {
  assert.deepEqual(validateContentFields('info_page', { title: 'New title' }, { partial: true }), ok);
  assert.deepEqual(validateContentFields('info_page', { slug: 'Bad Slug' }, { partial: true }), { ok: false, field: 'slug', reason: 'bad_slug' });
  assert.deepEqual(validateContentFields('venue', { address: null }, { partial: true }), ok, 'clearing an optional field');
  assert.deepEqual(validateContentFields('venue', { name: null }, { partial: true }), { ok: false, field: 'name', reason: 'empty' });
  assert.deepEqual(validateContentFields('faq_group', {}, { partial: true }), ok);
});

test('every field of every kind enforces its limit at the boundary', () => {
  for (const [kind, rules] of Object.entries(CONTENT_FIELDS) as [ContentKind, (typeof CONTENT_FIELDS)[ContentKind]][]) {
    for (const [field, rule] of Object.entries(rules)) {
      if (rule.kind === 'slug') continue;
      const base: Record<string, unknown> = { title: 't', question: 'q', answerMd: 'a', name: 'n', slug: 's', bodyMd: 'b' };
      assert.deepEqual(validateContentFields(kind, { ...base, [field]: 'x'.repeat(rule.max) }, { partial: true }), ok, `${kind}.${field} at ${rule.max}`);
      assert.deepEqual(validateContentFields(kind, { ...base, [field]: 'x'.repeat(rule.max + 1) }, { partial: true }), { ok: false, field, reason: 'too_long' }, `${kind}.${field} over ${rule.max}`);
    }
  }
});

test('non-string values and unknown fields', () => {
  assert.deepEqual(validateContentFields('faq_group', { title: 42 }), { ok: false, field: 'title', reason: 'empty' });
  assert.deepEqual(validateContentFields('faq_group', { title: 'ok', somethingElse: '\u0000' }), ok, 'unknown fields are ignored');
});

test('the first problem is reported, in field order', () => {
  assert.deepEqual(validateContentFields('faq_entry', { question: 'a\nb', answerMd: '' }), { ok: false, field: 'question', reason: 'line_breaks' });
});

// ----------------------------------------------------------------------- label keys

test('the content label keys are registered with non-blank English defaults', () => {
  for (const [key, text] of Object.entries(CONTENT_LABELS)) {
    assert.ok(isLabelKey(key), `${key} is in the registry`);
    assert.ok(/\S/.test(text));
    assert.equal(LABEL_DEFAULTS[key as keyof typeof LABEL_DEFAULTS], text);
  }
  for (const key of ['faq.title', 'faq.empty_state', 'venues.title', 'venues.empty_state', 'pages.empty_state', 'pages.title', 'pages.back', 'nav.home', 'nav.menu', 'home.intro', 'home.dates', 'home.date_single']) assert.ok(isLabelKey(key), key);
});

test('the event home labels take the parameters the home screen supplies', () => {
  assert.deepEqual(labelParams('home.intro'), ['event']);
  assert.deepEqual(labelParams('home.dates'), ['start', 'end', 'timezone']);
  assert.deepEqual(labelParams('home.date_single'), ['start', 'timezone']);
});

test('every validation reason has a content.error key, so the repository can never yield an unregistered key', () => {
  for (const reason of ['empty', 'too_long', 'control_chars', 'line_breaks', 'bad_slug', 'bad_time', 'generic', 'not_allowed', 'duplicate']) {
    assert.ok(isLabelKey(`content.error.${reason}`), `content.error.${reason}`);
  }
});

// ------------------------------------------------- the database CHECKs stay in step

test('the limits and the slug pattern match the CHECK constraints in the migrations', () => {
  const dir = join(__dirname, '../../../supabase/migrations');
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const limitOf = (name: string) => {
    const m = sql.match(new RegExp(`CONSTRAINT "${name}" CHECK \\(([^\\n]*)\\)`));
    assert.ok(m, `${name} is in the migrations`);
    const n = m[1].match(/char_length\([^)]*\) <= (\d+)/);
    assert.ok(n, `${name} has a length limit`);
    return Number(n[1]);
  };
  assert.equal(limitOf('faq_groups_title_check'), CONTENT_LIMITS.faqGroupTitle);
  assert.equal(limitOf('faq_entries_question_check'), CONTENT_LIMITS.faqQuestion);
  assert.equal(limitOf('faq_entries_answer_check'), CONTENT_LIMITS.faqAnswer);
  assert.equal(limitOf('venues_name_check'), CONTENT_LIMITS.venueName);
  assert.equal(limitOf('venues_address_check'), CONTENT_LIMITS.venueAddress);
  assert.equal(limitOf('venues_notes_check'), CONTENT_LIMITS.venueNotes);
  assert.equal(limitOf('info_pages_title_check'), CONTENT_LIMITS.pageTitle);
  assert.equal(limitOf('info_pages_body_check'), CONTENT_LIMITS.pageBody);
  assert.equal(limitOf('info_pages_slug_check'), CONTENT_LIMITS.slug);
  const slug = sql.match(/CONSTRAINT "info_pages_slug_check" CHECK \(([^\n]*)\)/);
  assert.ok(slug && slug[1].includes(`'${SLUG_PATTERN.source}'`), 'the SQL slug regex equals SLUG_PATTERN');
});
