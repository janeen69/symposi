import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCHEDULE_LIMITS, dayKeyInZone, formatInZone, isTimeZone, validateScheduleFields, utcToZonedLocal, zonedLocalToUtc } from './index';

const ok = { ok: true };

// ------------------------------------------------------------------ validation

test('lists: a name is one line of 1 to 80 characters', () => {
  for (const kind of ['track', 'room', 'session_type'] as const) {
    assert.deepEqual(validateScheduleFields(kind, { name: 'Engineering' }), ok);
    assert.deepEqual(validateScheduleFields(kind, { name: '   ' }), { ok: false, field: 'name', reason: 'empty' });
    assert.deepEqual(validateScheduleFields(kind, { name: 'x'.repeat(81) }), { ok: false, field: 'name', reason: 'too_long' });
    assert.deepEqual(validateScheduleFields(kind, { name: 'a\nb' }), { ok: false, field: 'name', reason: 'line_breaks' });
    assert.deepEqual(validateScheduleFields(kind, {}), { ok: false, field: 'name', reason: 'empty' });
  }
});

test('speakers: name required; title, company and biography optional and limited', () => {
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada' }), ok);
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada', jobTitle: null, company: null, bioMd: null }), ok);
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada', jobTitle: 'x'.repeat(121) }), { ok: false, field: 'jobTitle', reason: 'too_long' });
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada', company: ' ' }), { ok: false, field: 'company', reason: 'empty' });
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada', bioMd: 'x'.repeat(5001) }), { ok: false, field: 'bioMd', reason: 'too_long' });
  assert.deepEqual(validateScheduleFields('speaker', { name: 'Ada', bioMd: 'x'.repeat(5000) }), ok);
  assert.deepEqual(validateScheduleFields('speaker', { bioMd: 'only' }, { partial: true }), ok);
  assert.deepEqual(validateScheduleFields('speaker', { name: null }, { partial: true }), { ok: false, field: 'name', reason: 'empty' });
});

test('sessions: title, abstract and the time range', () => {
  const times = { startAt: '2027-06-01T08:00:00.000Z', endAt: '2027-06-01T09:00:00.000Z' };
  assert.deepEqual(validateScheduleFields('session', { title: 'Keynote', ...times }), ok);
  assert.deepEqual(validateScheduleFields('session', { title: 'Keynote', abstractMd: '**Hi**', ...times }), ok);
  assert.deepEqual(validateScheduleFields('session', { title: ' ', ...times }), { ok: false, field: 'title', reason: 'empty' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T', abstractMd: 'x'.repeat(10001), ...times }), { ok: false, field: 'abstractMd', reason: 'too_long' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T', startAt: times.endAt, endAt: times.startAt }), { ok: false, field: 'endAt', reason: 'bad_time' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T', startAt: times.startAt, endAt: times.startAt }), { ok: false, field: 'endAt', reason: 'bad_time' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T', startAt: 'not a date', endAt: times.endAt }), { ok: false, field: 'startAt', reason: 'bad_time' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T', startAt: times.startAt }), { ok: false, field: 'endAt', reason: 'bad_time' });
  assert.deepEqual(validateScheduleFields('session', { title: 'T' }, { partial: true }), ok, 'an update may leave the times out');
});

test('hostile text is accepted as text: it is rendered literally, never as markup', () => {
  assert.deepEqual(validateScheduleFields('session', { title: '<script>x</script>', abstractMd: '<img src=x onerror=y>', startAt: '2027-06-01T08:00:00Z', endAt: '2027-06-01T09:00:00Z' }), ok);
});

test('the limits match the CHECK constraints in the migrations', () => {
  const dir = join(__dirname, '../../../supabase/migrations');
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  const limitOf = (name: string) => {
    const m = sql.match(new RegExp(`CONSTRAINT "${name}" CHECK \\(([^\\n]*)\\)`));
    assert.ok(m, `${name} is in the migrations`);
    const n = m[1].match(/char_length\([^)]*\) <= (\d+)/);
    assert.ok(n, `${name} has a length limit`);
    return Number(n[1]);
  };
  for (const t of ['tracks', 'rooms', 'session_types']) assert.equal(limitOf(`${t}_name_check`), SCHEDULE_LIMITS.listName, t);
  assert.equal(limitOf('speakers_name_check'), SCHEDULE_LIMITS.speakerName);
  assert.equal(limitOf('speakers_job_title_check'), SCHEDULE_LIMITS.speakerTitle);
  assert.equal(limitOf('speakers_company_check'), SCHEDULE_LIMITS.speakerCompany);
  assert.equal(limitOf('speakers_bio_check'), SCHEDULE_LIMITS.speakerBio);
  assert.equal(limitOf('sessions_title_check'), SCHEDULE_LIMITS.sessionTitle);
  assert.equal(limitOf('sessions_abstract_check'), SCHEDULE_LIMITS.sessionAbstract);
});

// ------------------------------------------------------------------ time zones

test('a London summer time is one hour ahead of UTC; winter is the same as UTC', () => {
  assert.equal(zonedLocalToUtc('2027-06-01T09:00', 'Europe/London'), '2027-06-01T08:00:00.000Z');
  assert.equal(zonedLocalToUtc('2027-01-15T09:00', 'Europe/London'), '2027-01-15T09:00:00.000Z');
  assert.equal(utcToZonedLocal('2027-06-01T08:00:00.000Z', 'Europe/London'), '2027-06-01T09:00');
});

test('other zones, including a half-hour offset and one east of the date line', () => {
  assert.equal(zonedLocalToUtc('2027-06-01T09:00', 'America/New_York'), '2027-06-01T13:00:00.000Z');
  assert.equal(zonedLocalToUtc('2027-06-01T09:00', 'Asia/Kolkata'), '2027-06-01T03:30:00.000Z');
  assert.equal(zonedLocalToUtc('2027-06-01T09:00', 'Pacific/Auckland'), '2027-05-31T21:00:00.000Z');
  assert.equal(utcToZonedLocal('2027-05-31T21:00:00.000Z', 'Pacific/Auckland'), '2027-06-01T09:00');
});

test('the hour skipped when clocks go forward does not exist', () => {
  // London, 2027-03-28: 01:00 jumps to 02:00.
  assert.equal(zonedLocalToUtc('2027-03-28T01:30', 'Europe/London'), null);
  assert.equal(zonedLocalToUtc('2027-03-28T00:59', 'Europe/London'), '2027-03-28T00:59:00.000Z');
  assert.equal(zonedLocalToUtc('2027-03-28T02:00', 'Europe/London'), '2027-03-28T01:00:00.000Z');
});

test('the hour repeated when clocks go back takes its first occurrence', () => {
  // London, 2027-10-31: 02:00 BST goes back to 01:00 GMT, so 01:30 happens twice.
  assert.equal(zonedLocalToUtc('2027-10-31T01:30', 'Europe/London'), '2027-10-31T00:30:00.000Z');
  assert.equal(utcToZonedLocal('2027-10-31T01:30:00.000Z', 'Europe/London'), '2027-10-31T01:30');
});

test('a round trip returns the typed time for every ordinary time of day', () => {
  for (const tz of ['Europe/London', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe']) {
    for (const local of ['2027-02-10T00:00', '2027-02-10T23:59', '2027-07-10T12:15']) {
      const utc = zonedLocalToUtc(local, tz);
      assert.ok(utc, `${tz} ${local}`);
      assert.equal(utcToZonedLocal(utc, tz), local, `${tz} ${local}`);
    }
  }
});

test('the day of an instant is its day in the event zone, so late evening in London is still that day', () => {
  assert.equal(dayKeyInZone('2027-06-01T22:30:00.000Z', 'Europe/London'), '2027-06-01'); // 23:30 BST
  assert.equal(dayKeyInZone('2027-06-01T23:30:00.000Z', 'Europe/London'), '2027-06-02'); // 00:30 BST next day
  assert.equal(dayKeyInZone('2027-06-01T23:30:00.000Z', 'America/New_York'), '2027-06-01');
});

test('bad input gives null, never a guess', () => {
  assert.equal(zonedLocalToUtc('2027-06-01 09:00', 'Europe/London'), null);
  assert.equal(zonedLocalToUtc('2027-02-30T09:00', 'Europe/London'), null);
  assert.equal(zonedLocalToUtc('2027-06-01T25:00', 'Europe/London'), null);
  assert.equal(zonedLocalToUtc('2027-06-01T09:00', 'Not/AZone'), null);
  assert.equal(utcToZonedLocal('nonsense', 'Europe/London'), null);
  assert.equal(dayKeyInZone('nonsense', 'Europe/London'), null);
  assert.equal(isTimeZone('Europe/London'), true);
  assert.equal(isTimeZone('Not/AZone'), false);
});

test('formatting shows the time in the event zone', () => {
  assert.equal(formatInZone('2027-06-01T08:00:00.000Z', 'Europe/London', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), '09:00');
  assert.equal(formatInZone('2027-06-01T08:00:00.000Z', 'America/New_York', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), '04:00');
  assert.equal(formatInZone('nonsense', 'Europe/London', { hour: '2-digit' }), 'nonsense');
});
