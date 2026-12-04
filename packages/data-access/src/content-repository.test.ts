import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ContentRepository } from './content-repository';

type Reply = { data?: unknown; error?: { code?: string; message?: string } | null };
type Call = { op: 'select' | 'insert' | 'update' | 'delete'; table: string; filters: [string, unknown][]; orders: string[]; columns?: string; payload?: Record<string, unknown> };

/** A chainable stand-in for supabase-js's query builder. `handler` decides each reply and may throw to simulate a network failure. */
function fakeClient(handler: (call: Call, index: number) => Reply) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { op: 'select', table, filters: [], orders: [] };
      const builder: Record<string, unknown> = {
        select(columns?: string) { call.columns = columns; return builder; },
        insert(payload: Record<string, unknown>) { call.op = 'insert'; call.payload = payload; return builder; },
        update(payload: Record<string, unknown>) { call.op = 'update'; call.payload = payload; return builder; },
        delete() { call.op = 'delete'; return builder; },
        eq(col: string, val: unknown) { call.filters.push([col, val]); return builder; },
        order(col: string) { call.orders.push(col); return builder; },
        then(resolve: (r: Reply) => void, reject: (e: unknown) => void) {
          const index = calls.push(call) - 1;
          try { resolve(handler(call, index)); } catch (e) { reject(e); }
        },
      };
      return builder;
    },
  };
  return { repo: new ContentRepository(client as unknown as SupabaseClient), calls };
}

const base = { id: 'r1', organisation_id: 'o1', event_id: 'e1', sort_order: 0, is_published: false, created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z' };
const scope = { organisationId: 'o1', eventId: 'e1' };
const ok = (data: unknown): Reply => ({ data, error: null });
const err = (code: string, message = 'raw database text'): Reply => ({ error: { code, message } });

// =============================================================================== listContent

test('listContent: four ordered reads of one event, mapped to camelCase, as one set', async () => {
  const rows: Record<string, unknown[]> = {
    faq_groups: [{ ...base, id: 'g1', title: 'General' }],
    faq_entries: [{ ...base, id: 'q1', group_id: 'g1', question: 'Where?', answer_md: 'Here' }],
    venues: [{ ...base, id: 'v1', name: 'Hall', address: null, notes_md: 'Notes' }],
    info_pages: [{ ...base, id: 'p1', slug: 'about', title: 'About', body_md: 'Body' }],
  };
  const { repo, calls } = fakeClient((c) => ok(rows[c.table]));
  const res = await repo.listContent('e1');
  assert.deepEqual(res, {
    ok: true,
    value: {
      faqGroups: [{ id: 'g1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', title: 'General' }],
      faqEntries: [{ id: 'q1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', groupId: 'g1', question: 'Where?', answerMd: 'Here' }],
      venues: [{ id: 'v1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', name: 'Hall', address: null, notesMd: 'Notes' }],
      infoPages: [{ id: 'p1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', slug: 'about', title: 'About', bodyMd: 'Body' }],
    },
  });
  assert.deepEqual(calls.map((c) => c.table).sort(), ['faq_entries', 'faq_groups', 'info_pages', 'venues']);
  for (const c of calls) {
    assert.deepEqual(c.filters, [['event_id', 'e1']]);
    assert.deepEqual(c.orders, ['sort_order', 'created_at', 'id'], 'reading order');
  }
});

test('the per-kind reads each ask one table of one event, in reading order, and map to camelCase', async () => {
  const reads = [
    ['listFaqGroups', 'faq_groups', { ...base, title: 'General' }, { title: 'General' }],
    ['listFaqEntries', 'faq_entries', { ...base, group_id: 'g1', question: 'Where?', answer_md: 'Here' }, { groupId: 'g1', question: 'Where?', answerMd: 'Here' }],
    ['listVenues', 'venues', { ...base, name: 'Hall', address: '1 Road\nTown', notes_md: null }, { name: 'Hall', address: '1 Road\nTown', notesMd: null }],
    ['listInfoPages', 'info_pages', { ...base, slug: 'about', title: 'About', body_md: 'Body' }, { slug: 'about', title: 'About', bodyMd: 'Body' }],
  ] as const;
  for (const [method, table, row, mapped] of reads) {
    const { repo, calls } = fakeClient(() => ok([row]));
    const res = await repo[method]('e1');
    assert.ok(res.ok, method);
    assert.equal((res.value as unknown[]).length, 1);
    assert.deepEqual((res.value as Record<string, unknown>[])[0], { id: 'r1', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', ...mapped });
    assert.equal(calls.length, 1, `${method} makes one request`);
    assert.equal(calls[0].table, table);
    assert.deepEqual(calls[0].filters, [['event_id', 'e1']]);
    assert.deepEqual(calls[0].orders, ['sort_order', 'created_at', 'id']);
  }
});

test('a per-kind read fails with a label key, never raw text, and does not throw', async () => {
  const denied = fakeClient(() => err('42501'));
  assert.deepEqual(await denied.repo.listVenues('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
  const down = fakeClient(() => { throw new Error('network'); });
  assert.deepEqual(await down.repo.listFaqGroups('e1'), { ok: false, labelKey: 'content.error.generic' });
});

test('listContent: an empty event is a success with four empty lists', async () => {
  const { repo } = fakeClient(() => ok([]));
  assert.deepEqual(await repo.listContent('e1'), { ok: true, value: { faqGroups: [], faqEntries: [], venues: [], infoPages: [] } });
});

test('listContent: one failed read fails the whole set, with a label key and no raw text', async () => {
  const { repo } = fakeClient((c) => (c.table === 'venues' ? err('42501') : ok([])));
  assert.deepEqual(await repo.listContent('e1'), { ok: false, labelKey: 'content.error.not_allowed' });
  const other = fakeClient((c) => (c.table === 'faq_groups' ? err('XX000', 'relation "faq_groups" secret') : ok([])));
  const res = await other.repo.listContent('e1');
  assert.deepEqual(res, { ok: false, labelKey: 'content.error.generic' });
  assert.ok(!JSON.stringify(res).includes('secret'));
});

test('listContent: a thrown network failure does not throw', async () => {
  const { repo } = fakeClient(() => { throw new TypeError('Failed to fetch'); });
  assert.deepEqual(await repo.listContent('e1'), { ok: false, labelKey: 'content.error.generic' });
});

// ================================================================================== create

test('create: each kind sends only its own fields plus the scope', async () => {
  const cases: [string, (r: ContentRepository) => Promise<unknown>, string, Record<string, unknown>][] = [
    ['faq_group', (r) => r.createFaqGroup(scope, { title: 'In-Person' }), 'faq_groups', { title: 'In-Person' }],
    ['faq_entry', (r) => r.createFaqEntry(scope, { groupId: 'g1', question: 'Q?', answerMd: 'A' }), 'faq_entries', { group_id: 'g1', question: 'Q?', answer_md: 'A' }],
    ['venue', (r) => r.createVenue(scope, { name: 'Hall' }), 'venues', { name: 'Hall' }],
    ['venue full', (r) => r.createVenue(scope, { name: 'Hall', address: 'A\nB', notesMd: 'N' }), 'venues', { name: 'Hall', address: 'A\nB', notes_md: 'N' }],
    ['info_page', (r) => r.createInfoPage(scope, { slug: 'about', title: 'About', bodyMd: 'Body' }), 'info_pages', { slug: 'about', title: 'About', body_md: 'Body' }],
  ];
  for (const [name, call, table, fields] of cases) {
    const { repo, calls } = fakeClient(() => ok([{ ...base, ...fields }]));
    const res = await call(repo) as { ok: boolean };
    assert.equal(res.ok, true, name);
    assert.equal(calls.length, 1, name);
    assert.equal(calls[0].op, 'insert');
    assert.equal(calls[0].table, table);
    assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', ...fields }, name);
  }
});

test('create: sort order and published state are sent only when asked for', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...base, title: 'T' }]));
  await repo.createFaqGroup(scope, { title: 'T' }, { sortOrder: 3, isPublished: true });
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', title: 'T', sort_order: 3, is_published: true });
  await repo.createFaqGroup(scope, { title: 'T' });
  assert.ok(!('is_published' in (calls[1].payload as object)) && !('sort_order' in (calls[1].payload as object)), 'defaults are left to the database (unpublished)');
});

test('create: extra fields from the caller are never sent, in particular not updated_by', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...base, title: 'T' }]));
  await repo.createFaqGroup(scope, { title: 'T', updated_by: 'evil', updatedBy: 'evil', organisation_id: 'evil', id: 'evil', event_id: 'evil' } as never);
  assert.deepEqual(calls[0].payload, { organisation_id: 'o1', event_id: 'e1', title: 'T' });
});

test('create: the stored row comes back mapped', async () => {
  const { repo } = fakeClient(() => ok([{ ...base, id: 'new', name: 'Hall', address: null, notes_md: null }]));
  const res = await repo.createVenue(scope, { name: 'Hall' });
  assert.deepEqual(res, { ok: true, value: { id: 'new', organisationId: 'o1', eventId: 'e1', sortOrder: 0, isPublished: false, createdAt: base.created_at, updatedAt: base.updated_at, name: 'Hall', address: null, notesMd: null } });
});

test('create: invalid input is refused with the matching label key and nothing is sent', async () => {
  const cases: [string, (r: ContentRepository) => Promise<unknown>, string][] = [
    ['blank group title', (r) => r.createFaqGroup(scope, { title: '   ' }), 'content.error.empty'],
    ['group title with a line break', (r) => r.createFaqGroup(scope, { title: 'a\nb' }), 'content.error.line_breaks'],
    ['over-long group title', (r) => r.createFaqGroup(scope, { title: 'x'.repeat(121) }), 'content.error.too_long'],
    ['control character in a title', (r) => r.createFaqGroup(scope, { title: 'a\u0000b' }), 'content.error.control_chars'],
    ['entry without a group', (r) => r.createFaqEntry(scope, { groupId: '', question: 'Q', answerMd: 'A' }), 'content.error.empty'],
    ['entry answer too long', (r) => r.createFaqEntry(scope, { groupId: 'g', question: 'Q', answerMd: 'x'.repeat(10001) }), 'content.error.too_long'],
    ['entry question with a line break', (r) => r.createFaqEntry(scope, { groupId: 'g', question: 'a\nb', answerMd: 'A' }), 'content.error.line_breaks'],
    ['blank venue name', (r) => r.createVenue(scope, { name: '' }), 'content.error.empty'],
    ['blank venue address', (r) => r.createVenue(scope, { name: 'V', address: '  ' }), 'content.error.empty'],
    ['venue address too long', (r) => r.createVenue(scope, { name: 'V', address: 'x'.repeat(501) }), 'content.error.too_long'],
    ['venue notes with a control character', (r) => r.createVenue(scope, { name: 'V', notesMd: 'a\u001bb' }), 'content.error.control_chars'],
    ['bad slug', (r) => r.createInfoPage(scope, { slug: 'About Us', title: 'T', bodyMd: 'B' }), 'content.error.bad_slug'],
    ['page without a body', (r) => r.createInfoPage(scope, { slug: 'about', title: 'T', bodyMd: '' }), 'content.error.empty'],
    ['page body too long', (r) => r.createInfoPage(scope, { slug: 'about', title: 'T', bodyMd: 'x'.repeat(20001) }), 'content.error.too_long'],
  ];
  for (const [name, call, labelKey] of cases) {
    const { repo, calls } = fakeClient(() => ok([base]));
    assert.deepEqual(await call(repo), { ok: false, labelKey }, name);
    assert.equal(calls.length, 0, `${name}: nothing was sent`);
  }
});

test('create: HTML-looking text is valid input and is sent unchanged', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...base, question: 'q', answer_md: 'a' }]));
  const res = await repo.createFaqEntry(scope, { groupId: 'g', question: '<b>Q</b>', answerMd: '<script>alert(1)</script> [x](javascript:alert(1))' });
  assert.equal(res.ok, true);
  assert.equal((calls[0].payload as Record<string, unknown>).answer_md, '<script>alert(1)</script> [x](javascript:alert(1))');
});

test('create: database errors become label keys, with no raw text', async () => {
  const run = (reply: Reply | (() => never)) => fakeClient(() => (typeof reply === 'function' ? reply() : reply)).repo.createVenue(scope, { name: 'V' });
  assert.deepEqual(await run(err('42501')), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await run(err('23505')), { ok: false, labelKey: 'content.error.duplicate' });
  assert.deepEqual(await run(err('23514')), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await run(err('23503')), { ok: false, labelKey: 'content.error.generic' });
  assert.deepEqual(await run(ok([])), { ok: false, labelKey: 'content.error.not_allowed' }, 'no row back means it did not happen');
  assert.deepEqual(await run(() => { throw new TypeError('Failed to fetch'); }), { ok: false, labelKey: 'content.error.generic' });
  assert.ok(!JSON.stringify(await run(err('XX000', 'relation "venues" secret detail'))).includes('secret'));
});

// ================================================================================== update

test('update: sends only the supplied fields for the given id and returns the stored row', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...base, id: 'r1', slug: 'renamed', title: 'T', body_md: 'B' }]));
  const res = await repo.updateInfoPage('r1', { slug: 'renamed' });
  assert.equal(res.ok && res.value.slug, 'renamed');
  assert.equal(calls[0].op, 'update');
  assert.deepEqual(calls[0].payload, { slug: 'renamed' });
  assert.deepEqual(calls[0].filters, [['id', 'r1']]);
});

test('update: clearing an optional field sends null; moving an entry sends group_id', async () => {
  const a = fakeClient(() => ok([{ ...base, name: 'V', address: null, notes_md: null }]));
  await a.repo.updateVenue('r1', { address: null, notesMd: null });
  assert.deepEqual(a.calls[0].payload, { address: null, notes_md: null });
  const b = fakeClient(() => ok([{ ...base, group_id: 'g2', question: 'Q', answer_md: 'A' }]));
  const res = await b.repo.updateFaqEntry('r1', { groupId: 'g2' });
  assert.deepEqual(b.calls[0].payload, { group_id: 'g2' });
  assert.equal(res.ok && res.value.groupId, 'g2');
});

test('update: invalid patches are refused and nothing is sent', async () => {
  const cases: [string, (r: ContentRepository) => Promise<unknown>, string][] = [
    ['empty patch', (r) => r.updateFaqGroup('r1', {}), 'content.error.empty'],
    ['blank title', (r) => r.updateFaqGroup('r1', { title: ' ' }), 'content.error.empty'],
    ['bad slug', (r) => r.updateInfoPage('r1', { slug: 'Bad Slug' }), 'content.error.bad_slug'],
    ['null name', (r) => r.updateVenue('r1', { name: null as never }), 'content.error.empty'],
    ['empty group id', (r) => r.updateFaqEntry('r1', { groupId: '' }), 'content.error.empty'],
    ['over-long answer', (r) => r.updateFaqEntry('r1', { answerMd: 'x'.repeat(10001) }), 'content.error.too_long'],
  ];
  for (const [name, call, labelKey] of cases) {
    const { repo, calls } = fakeClient(() => ok([base]));
    assert.deepEqual(await call(repo), { ok: false, labelKey }, name);
    assert.equal(calls.length, 0, name);
  }
});

test('update: no matching row is reported as not allowed; duplicates and failures map to label keys', async () => {
  assert.deepEqual(await fakeClient(() => ok([])).repo.updateVenue('r1', { name: 'V' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => err('23505')).repo.updateInfoPage('r1', { slug: 'taken' }), { ok: false, labelKey: 'content.error.duplicate' });
  assert.deepEqual(await fakeClient(() => err('42501')).repo.updateVenue('r1', { name: 'V' }), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => { throw new Error('x'); }).repo.updateVenue('r1', { name: 'V' }), { ok: false, labelKey: 'content.error.generic' });
});

// ================================================================================== delete

test('delete: reports removal, and a delete of nothing that is really nothing is a no-op', async () => {
  const removed = fakeClient(() => ok([{ id: 'r1' }]));
  assert.deepEqual(await removed.repo.deleteVenue('r1'), { ok: true, value: { removed: true } });
  assert.equal(removed.calls.length, 1, 'no re-read needed');
  assert.deepEqual(removed.calls[0].filters, [['id', 'r1']]);
  const gone = fakeClient((c) => (c.op === 'delete' ? ok([]) : ok([])));
  assert.deepEqual(await gone.repo.deleteFaqGroup('r1'), { ok: true, value: { removed: false } });
});

test('delete: zero rows removed but the row still exists means it was denied', async () => {
  const { repo, calls } = fakeClient((c) => (c.op === 'delete' ? ok([]) : ok([{ id: 'r1' }])));
  assert.deepEqual(await repo.deleteInfoPage('r1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(calls.map((c) => c.op), ['delete', 'select']);
});

test('delete: errors and thrown failures become label keys', async () => {
  assert.deepEqual(await fakeClient(() => err('42501')).repo.deleteFaqEntry('r1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient((c) => (c.op === 'delete' ? ok([]) : err('42501'))).repo.deleteFaqEntry('r1'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => { throw new Error('x'); }).repo.deleteFaqEntry('r1'), { ok: false, labelKey: 'content.error.generic' });
});

// ========================================================================== setPublished

test('setPublished sends only the flag, for the given kind, and reports it', async () => {
  const { repo, calls } = fakeClient(() => ok([{ ...base, name: 'V', is_published: true }]));
  assert.deepEqual(await repo.setPublished('venue', 'r1', true), { ok: true, value: { id: 'r1', isPublished: true } });
  assert.equal(calls[0].table, 'venues');
  assert.deepEqual(calls[0].payload, { is_published: true });
  const { repo: repo2, calls: calls2 } = fakeClient(() => ok([base]));
  await repo2.setPublished('faq_entry', 'r2', false);
  assert.equal(calls2[0].table, 'faq_entries');
  assert.deepEqual(calls2[0].payload, { is_published: false });
});

test('setPublished: denied or missing rows are not allowed', async () => {
  assert.deepEqual(await fakeClient(() => ok([])).repo.setPublished('venue', 'r1', true), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await fakeClient(() => err('42501')).repo.setPublished('venue', 'r1', true), { ok: false, labelKey: 'content.error.not_allowed' });
});

// ================================================================================ reorder

test('reorder: one update per row, in sequence, giving 0..n-1 within the event', async () => {
  const { repo, calls } = fakeClient((c) => ok([{ id: c.filters[0][1] }]));
  assert.deepEqual(await repo.reorder('faq_group', 'e1', ['c', 'a', 'b']), { ok: true, value: { updated: 3 } });
  assert.deepEqual(calls.map((c) => c.payload), [{ sort_order: 0 }, { sort_order: 1 }, { sort_order: 2 }]);
  assert.deepEqual(calls.map((c) => c.filters), [[['id', 'c'], ['event_id', 'e1']], [['id', 'a'], ['event_id', 'e1']], [['id', 'b'], ['event_id', 'e1']]]);
  assert.ok(calls.every((c) => c.table === 'faq_groups'));
});

test('reorder stops at the first failure and says so', async () => {
  const { repo, calls } = fakeClient((_c, i) => (i === 1 ? err('42501') : ok([{ id: 'x' }])));
  assert.deepEqual(await repo.reorder('venue', 'e1', ['a', 'b', 'c']), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.equal(calls.length, 2, 'the third update was never attempted');
  const missing = fakeClient((_c, i) => (i === 0 ? ok([]) : ok([{ id: 'x' }])));
  assert.deepEqual(await missing.repo.reorder('venue', 'e1', ['a', 'b']), { ok: false, labelKey: 'content.error.not_allowed' }, 'a row that matched nothing');
  assert.equal(missing.calls.length, 1);
});

test('reorder rejects an empty or duplicated list without sending anything', async () => {
  for (const ids of [[], ['a', 'a']]) {
    const { repo, calls } = fakeClient(() => ok([{ id: 'x' }]));
    assert.deepEqual(await repo.reorder('venue', 'e1', ids), { ok: false, labelKey: 'content.error.empty' });
    assert.equal(calls.length, 0);
  }
});

test('reorder: a thrown failure does not throw', async () => {
  assert.deepEqual(await fakeClient(() => { throw new Error('x'); }).repo.reorder('venue', 'e1', ['a']), { ok: false, labelKey: 'content.error.generic' });
});
