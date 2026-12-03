import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFaqTree, sortContent } from './faq';

const row = (id: string, sortOrder: number, createdAt?: string) => ({ id, sortOrder, createdAt });

test('sortContent: by sort order, then creation time, then id', () => {
  const sorted = sortContent([row('c', 2), row('b', 1, '2027-01-02'), row('a', 1, '2027-01-01'), row('d', 1, '2027-01-02')]);
  assert.deepEqual(sorted.map((r) => r.id), ['a', 'b', 'd', 'c']);
});

test('sortContent: ties are stable and deterministic whatever the input order', () => {
  const rows = [row('x', 0, '2027-01-01'), row('y', 0, '2027-01-01'), row('z', 0, '2027-01-01')];
  assert.deepEqual(sortContent(rows).map((r) => r.id), ['x', 'y', 'z']);
  assert.deepEqual(sortContent([...rows].reverse()).map((r) => r.id), ['x', 'y', 'z']);
});

test('sortContent: a missing creation time sorts before a present one and does not throw', () => {
  assert.deepEqual(sortContent([row('b', 0, '2027-01-01'), row('a', 0)]).map((r) => r.id), ['a', 'b']);
});

test('sortContent does not mutate its input', () => {
  const rows = [row('b', 2), row('a', 1)];
  sortContent(rows);
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a']);
});

test('buildFaqTree: groups and entries in reading order, empty groups kept', () => {
  const groups = [row('g2', 2), row('g1', 1), row('g3', 3)];
  const entries = [
    { ...row('e3', 2), groupId: 'g1' }, { ...row('e1', 1), groupId: 'g1' }, { ...row('e2', 1), groupId: 'g2' },
  ];
  const tree = buildFaqTree(groups, entries);
  assert.deepEqual(tree.map((n) => [n.group.id, n.entries.map((e) => e.id)]), [['g1', ['e1', 'e3']], ['g2', ['e2']], ['g3', []]]);
});

test('buildFaqTree: an entry whose group is not present is left out, and inputs are untouched', () => {
  const groups = [row('g1', 1)];
  const entries = [{ ...row('e1', 1), groupId: 'g1' }, { ...row('orphan', 1), groupId: 'hidden' }];
  const tree = buildFaqTree(groups, entries);
  assert.deepEqual(tree.map((n) => n.entries.map((e) => e.id)), [['e1']]);
  assert.equal(entries.length, 2);
  assert.deepEqual(buildFaqTree([], entries), []);
  assert.deepEqual(buildFaqTree(groups, []), [{ group: groups[0], entries: [] }]);
});
