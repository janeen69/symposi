// Organiser-written text is shown to every attendee. End to end: an organiser saves hostile text, an
// attendee reads it through the real stack, and the parsed tree contains only inert, supported nodes.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { parseMarkdown, safeHref, toEscapedHtml, toPlainText, type Document, type Inline } from '@symposi/content';
import { ContentRepository } from '@symposi/data-access';
import { cleanup, memberOf, preflight, sql } from './harness';
import { must, world } from './content-helpers';

before(preflight);
after(cleanup);

const HOSTILE = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '[click me](javascript:alert(1))',
  '[click me](JaVaScRiPt:alert(1))',
  '[click me](java\tscript:alert(1))',
  '[click me](data:text/html,<script>alert(1)</script>)',
  '[click me](//evil.example/phish)',
  '![tracking pixel](https://evil.example/pixel.png)',
  '**<b onclick=alert(1)>bold</b>** and `<script>`',
  '&lt;script&gt;alert(1)&lt;/script&gt; &#60;img src=x&#62;',
  '"><svg onload=alert(1)>',
  '[ok](https://example.org/fine) [bad](javascript:alert(1)) [mail](mailto:team@example.org)',
];

/** Every node is a supported type, and every link is an allow-listed absolute address. */
function assertInert(doc: Document, label: string) {
  const inline = (nodes: Inline[]) => {
    for (const n of nodes) {
      assert.ok(['text', 'break', 'strong', 'em', 'code', 'link'].includes(n.type), `${label}: node type ${n.type}`);
      if (n.type === 'link') { assert.equal(safeHref(n.href), n.href, `${label}: unsafe link ${n.href}`); assert.equal(n.external, true); inline(n.children); }
      if (n.type === 'strong' || n.type === 'em') inline(n.children);
    }
  };
  for (const b of doc) {
    assert.ok(['paragraph', 'heading', 'list'].includes(b.type), `${label}: block type ${b.type}`);
    if (b.type === 'list') b.items.forEach(inline); else inline(b.children);
  }
}

test('hostile Markdown saved by an organiser is stored unchanged, read by an attendee, and parsed into inert nodes only', async () => {
  const w = await world();
  const attendee = await memberOf(w.orgId, w.eventId, ['attendee']);
  const group = must(await w.repo.createFaqGroup(w.scope, { title: '<script>alert("group")</script>' }, { isPublished: true }));
  const sent: Record<string, string> = {};
  for (const [i, text] of HOSTILE.entries()) {
    const entry = must(await w.repo.createFaqEntry(w.scope, { groupId: group.id, question: `<i>Question ${i}</i> "quoted"`, answerMd: text }, { isPublished: true }));
    sent[entry.id] = text;
  }
  const venue = must(await w.repo.createVenue(w.scope, { name: '<img src=x onerror=alert(1)>', address: '<b>Floor 2</b>\n"Main" & Sons', notesMd: HOSTILE.join('\n\n') }, { isPublished: true }));
  const page = must(await w.repo.createInfoPage(w.scope, { slug: 'about', title: '<script>', bodyMd: HOSTILE.join('\n\n') }, { isPublished: true }));

  const read = must(await new ContentRepository(attendee.supabase).listContent(w.eventId));

  // 1. Stored and returned byte for byte: there is no server-side rewriting to rely on, or to trip over.
  for (const e of read.faqEntries) assert.equal(e.answerMd, sent[e.id], 'FAQ answer unchanged');
  assert.equal(read.faqGroups.find((g) => g.id === group.id)?.title, '<script>alert("group")</script>', 'plain-text fields are stored as typed');
  const v = read.venues.find((x) => x.id === venue.id)!;
  assert.equal(v.name, '<img src=x onerror=alert(1)>');
  assert.equal(v.address, '<b>Floor 2</b>\n"Main" & Sons', 'address keeps markup characters and line breaks as plain text');
  assert.equal(read.infoPages.find((p) => p.id === page.id)?.bodyMd, HOSTILE.join('\n\n'));

  // 2. Everything an app would render from the Markdown fields is an inert tree.
  const sources = [...read.faqEntries.map((e) => e.answerMd), v.notesMd!, read.infoPages[0].bodyMd];
  for (const src of sources) {
    const doc = parseMarkdown(src);
    assertInert(doc, src.slice(0, 40));
    const html = toEscapedHtml(doc);
    assert.ok(!/<script|<img|<svg|onerror=|onclick=|onload=/i.test(html.replace(/&lt;[^]*?&gt;/g, '')), 'no live markup in the escaped rendering');
    assert.ok(!/href="(?!https?:|mailto:|tel:)/i.test(html), 'every rendered link is an allowed absolute address');
    assert.equal(typeof toPlainText(doc), 'string');
  }

  // 3. The one real link and the one real mailto in the mixed sample survive; the dangerous ones do not.
  const mixed = read.faqEntries.find((e) => e.answerMd.includes('[ok]'))!;
  const hrefs = JSON.stringify(parseMarkdown(mixed.answerMd)).match(/"href":"[^"]*"/g);
  assert.deepEqual(hrefs, ['"href":"https://example.org/fine"', '"href":"mailto:team@example.org"']);
});

test('control characters are refused before they reach the database; HTML-looking text is accepted', async () => {
  const w = await world();
  for (const bad of ['a\u0000b', 'a\u001bb']) {
    assert.deepEqual(await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Q', answerMd: bad }), { ok: false, labelKey: 'content.error.control_chars' });
    assert.deepEqual(await w.repo.createInfoPage(w.scope, { slug: 'ctl', title: 'T', bodyMd: bad }), { ok: false, labelKey: 'content.error.control_chars' });
  }
  const [{ n }] = await sql`select count(*)::int as n from public.faq_entries where event_id = ${w.eventId}`;
  assert.equal(n, 0, 'nothing was stored');
  assert.ok((await w.repo.createFaqEntry(w.scope, { groupId: w.groupId, question: 'Q', answerMd: '<b>bold</b> <script>x</script>' })).ok, 'HTML-looking text is valid input: it renders as literal text');
});

test('nothing in the stack ever turns organiser text into an image or a request', async () => {
  const w = await world();
  const page = must(await w.repo.createInfoPage(w.scope, { slug: 'pixels', title: 'T', bodyMd: '![a](https://evil.example/1.png) ![b](javascript:alert(1)) <img src="https://evil.example/2.png">' }));
  const body = must(await w.repo.updateInfoPage(page.id, { title: 'T2' })).bodyMd;
  const doc = parseMarkdown(body);
  const json = JSON.stringify(doc);
  assert.ok(!json.includes('"image"') && !json.includes('"link"'), 'no image node and no link node at all');
  assert.equal(toPlainText(doc), body, 'it is all literal text');
  assert.ok(!toEscapedHtml(doc).includes('<img'), 'and no <img> is emitted');
});
