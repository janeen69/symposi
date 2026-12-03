// An attendee of several events, and stored data the loader must ignore.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LabelsRepository } from '@symposi/data-access';
import { createEventLabelResolver, createEventLabelsLoader } from '@symposi/labels';
import { addMembership, cleanup, makeEvent, makeEventIn, memberOf, preflight, signInWithCode, sql, type Person } from './harness';

before(preflight);
after(cleanup);

const KEY = 'auth.error.generic';
const DEFAULT = 'Something went wrong. Please try again.';
const text = (t: unknown, path: string) => path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], t);
const seed = (orgId: string, eventId: string, key: string, value: string) =>
  sql`insert into public.event_labels (organisation_id, event_id, key, value) values (${orgId}, ${eventId}, ${key}, ${value})`;
const loaderFor = (person: Person, eventId: string) =>
  createEventLabelsLoader({
    eventId,
    fetchOverrides: async () => {
      const r = await new LabelsRepository(person.supabase).listOverrides(eventId);
      if (!r.ok) throw new Error(r.labelKey);
      return r.value;
    },
  });

test('an attendee of two events gets each event’s own wording, never a mix', async () => {
  const first = await makeEvent();
  const sibling = await makeEventIn(first.orgId);
  const foreignOrg = await makeEvent();
  const person = await signInWithCode();
  await addMembership(first.orgId, first.eventId, { userId: person.userId }, ['attendee']);
  await addMembership(sibling.orgId, sibling.eventId, { userId: person.userId }, ['attendee']);
  await addMembership(foreignOrg.orgId, foreignOrg.eventId, { userId: person.userId }, ['attendee']);
  await seed(first.orgId, first.eventId, KEY, 'Summit wording');
  await seed(sibling.orgId, sibling.eventId, KEY, 'Forum wording');
  await seed(foreignOrg.orgId, foreignOrg.eventId, KEY, 'Other organisation wording');

  const loaders = [first, sibling, foreignOrg].map((e) => loaderFor(person, e.eventId));
  const [a, b, c] = await Promise.all(loaders.map((l) => l.getTranslation('en')));
  assert.equal(text(a, KEY), 'Summit wording');
  assert.equal(text(b, KEY), 'Forum wording');
  assert.equal(text(c, KEY), 'Other organisation wording');
  assert.ok(loaders.every((l) => l.source === 'network'));
});

test('a resolver bound to one event ignores rows of the person’s other events', async () => {
  const first = await makeEvent();
  const sibling = await makeEventIn(first.orgId);
  const person = await signInWithCode();
  await addMembership(first.orgId, first.eventId, { userId: person.userId }, ['attendee']);
  await addMembership(sibling.orgId, sibling.eventId, { userId: person.userId }, ['attendee']);
  await seed(first.orgId, first.eventId, KEY, 'Summit wording');
  await seed(sibling.orgId, sibling.eventId, KEY, 'Forum wording');

  const repo = new LabelsRepository(person.supabase);
  const a = await repo.listOverrides(first.eventId);
  const b = await repo.listOverrides(sibling.eventId);
  assert.ok(a.ok && b.ok);
  const both = [...a.value, ...b.value];
  assert.equal(both.length, 2, 'both events’ rows are in hand');
  assert.equal(createEventLabelResolver(first.eventId, both).t(KEY), 'Summit wording');
  assert.equal(createEventLabelResolver(sibling.eventId, both).t(KEY), 'Forum wording');
});

test('an event the person does not belong to shows defaults, not another event’s wording', async () => {
  const mine = await makeEvent();
  const theirs = await makeEventIn(mine.orgId);
  const person = await memberOf(mine.orgId, mine.eventId, ['attendee']);
  await seed(mine.orgId, mine.eventId, KEY, 'Mine');
  await seed(theirs.orgId, theirs.eventId, KEY, 'Theirs');
  const loader = loaderFor(person, theirs.eventId);
  assert.equal(text(await loader.getTranslation('en'), KEY), DEFAULT);
  assert.equal(loader.source, 'network', 'the read succeeded: it was simply empty');
});

test('a stored key this app does not know is returned by the database but ignored by the loader', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await memberOf(orgId, eventId, ['attendee']);
  await seed(orgId, eventId, 'future.feature.title', 'Written by a newer app version');
  await seed(orgId, eventId, KEY, 'Known wording');

  const rows = await new LabelsRepository(person.supabase).listOverrides(eventId);
  assert.ok(rows.ok);
  assert.deepEqual(rows.value.map((r) => r.key), [KEY, 'future.feature.title'], 'the database accepts any well-formed key');

  const t = await loaderFor(person, eventId).getTranslation('en');
  assert.equal(text(t, KEY), 'Known wording');
  assert.equal(text(t, 'future.feature.title'), undefined, 'not in the translation');
  assert.equal(createEventLabelResolver(eventId, rows.value).t('future.feature.title'), 'future.feature.title');
});

test('a stored value that no longer validates is ignored, so the default shows', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await memberOf(orgId, eventId, ['attendee']);
  await seed(orgId, eventId, KEY, 'Hello {{notAParameter}}');                  // a parameter the default does not have
  await seed(orgId, eventId, 'auth.error.not_signed_in', 'control\u0001char'); // control character
  const t = await loaderFor(person, eventId).getTranslation('en');
  assert.equal(text(t, KEY), DEFAULT);
  assert.equal(text(t, 'auth.error.not_signed_in'), 'You need to sign in to continue.');
});

test('markup written by an organiser reaches the attendee as literal text', async () => {
  const { orgId, eventId } = await makeEvent();
  const person = await memberOf(orgId, eventId, ['attendee']);
  await seed(orgId, eventId, KEY, '<img src=x onerror=alert(1)> & <b>bold</b>');
  const t = await loaderFor(person, eventId).getTranslation('en');
  assert.equal(text(t, KEY), '<img src=x onerror=alert(1)> & <b>bold</b>', 'stored and returned unchanged, to be rendered as text');
  assert.equal(typeof text(t, KEY), 'string');
});
