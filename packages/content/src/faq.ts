/** Anything with a position: order by sortOrder, then creation time, then id (equal sort orders are allowed). */
export type Ordered = { id: string; sortOrder: number; createdAt?: string };

const cmp = (a: string | undefined, b: string | undefined) => (a ?? '') < (b ?? '') ? -1 : (a ?? '') > (b ?? '') ? 1 : 0;

export function sortContent<T extends Ordered>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id));
}

export type FaqTree<G, E> = { group: G; entries: E[] }[];

/**
 * Groups entries under their groups, both in reading order. A group with no entries is kept; an
 * entry whose group is not in the input (for example a hidden group) is left out.
 */
export function buildFaqTree<G extends Ordered, E extends Ordered & { groupId: string }>(groups: readonly G[], entries: readonly E[]): FaqTree<G, E> {
  const byGroup = new Map<string, E[]>();
  for (const e of sortContent(entries)) {
    const list = byGroup.get(e.groupId);
    if (list) list.push(e); else byGroup.set(e.groupId, [e]);
  }
  return sortContent(groups).map((group) => ({ group, entries: byGroup.get(group.id) ?? [] }));
}
