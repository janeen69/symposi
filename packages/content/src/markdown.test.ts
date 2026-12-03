import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMarkdown } from './markdown';
import type { Document, Inline } from './tree';

const t = (value: string): Inline => ({ type: 'text', value });
const p = (...children: Inline[]): Document[number] => ({ type: 'paragraph', children });

// ------------------------------------------------------------------------- blocks

test('a paragraph; blank lines separate paragraphs; each line break is a hard break', () => {
  assert.deepEqual(parseMarkdown('Hello world'), [p(t('Hello world'))]);
  assert.deepEqual(parseMarkdown('a\n\nb'), [p(t('a')), p(t('b'))]);
  assert.deepEqual(parseMarkdown('line one\nline two'), [p(t('line one'), { type: 'break' }, t('line two'))]);
  assert.deepEqual(parseMarkdown('a\n\n\n\nb'), [p(t('a')), p(t('b'))], 'extra blank lines collapse');
});

test('headings: exactly ### or #### followed by a space', () => {
  assert.deepEqual(parseMarkdown('### Title'), [{ type: 'heading', level: 3, children: [t('Title')] }]);
  assert.deepEqual(parseMarkdown('#### Sub **bold**'), [{ type: 'heading', level: 4, children: [t('Sub '), { type: 'strong', children: [t('bold')] }] }]);
});

test('unsupported heading forms stay literal text', () => {
  for (const src of ['# One', '## Two', '##### Five', '###No space', '### ', '###', '#hashtag']) {
    assert.deepEqual(parseMarkdown(src), [p(t(src.trimEnd()))], src);
  }
});

test('unordered and ordered lists', () => {
  const items = (a: string, b: string) => [[t(a)], [t(b)]];
  assert.deepEqual(parseMarkdown('- a\n- b'), [{ type: 'list', ordered: false, items: items('a', 'b') }]);
  assert.deepEqual(parseMarkdown('* a\n* b'), [{ type: 'list', ordered: false, items: items('a', 'b') }]);
  assert.deepEqual(parseMarkdown('1. a\n2. b'), [{ type: 'list', ordered: true, items: items('a', 'b') }]);
  assert.deepEqual(parseMarkdown('10. a'), [{ type: 'list', ordered: true, items: [[t('a')]] }]);
  assert.deepEqual(parseMarkdown('- **b** and `c`'), [{ type: 'list', ordered: false, items: [[{ type: 'strong', children: [t('b')] }, t(' and '), { type: 'code', value: 'c' }]] }]);
});

test('a list changing kind starts a new list; a list can interrupt or be followed by a paragraph', () => {
  assert.deepEqual(parseMarkdown('- a\n1. b'), [
    { type: 'list', ordered: false, items: [[t('a')]] },
    { type: 'list', ordered: true, items: [[t('b')]] },
  ]);
  assert.deepEqual(parseMarkdown('Intro\n- a'), [p(t('Intro')), { type: 'list', ordered: false, items: [[t('a')]] }]);
  assert.deepEqual(parseMarkdown('- a\ntext'), [{ type: 'list', ordered: false, items: [[t('a')]] }, p(t('text'))]);
  assert.deepEqual(parseMarkdown('- a\n\n- b'), [
    { type: 'list', ordered: false, items: [[t('a')]] },
    { type: 'list', ordered: false, items: [[t('b')]] },
  ], 'a blank line ends a list');
});

test('unsupported Markdown is literal text: nested lists, tables, quotes, rules, indented code', () => {
  assert.deepEqual(parseMarkdown('- a\n  - nested'), [{ type: 'list', ordered: false, items: [[t('a')]] }, p(t('  - nested'))]);
  for (const src of ['> quote', '| a | b |\n|---|---|', '---', '***', '    indented code', '- ', '-', '*']) {
    const doc = parseMarkdown(src);
    assert.ok(doc.every((b) => b.type === 'paragraph'), `${JSON.stringify(src)} became only paragraphs`);
  }
  assert.deepEqual(parseMarkdown('> quote'), [p(t('> quote'))]);
  assert.deepEqual(parseMarkdown('---'), [p(t('---'))]);
});

test('a line starting with emphasis is not a list item', () => {
  assert.deepEqual(parseMarkdown('*italic* start'), [p({ type: 'em', children: [t('italic')] }, t(' start'))]);
  assert.deepEqual(parseMarkdown('**bold** start'), [p({ type: 'strong', children: [t('bold')] }, t(' start'))]);
});

test('numbers that are not list markers stay text', () => {
  assert.deepEqual(parseMarkdown('1.5 million'), [p(t('1.5 million'))]);
  assert.deepEqual(parseMarkdown('1)'), [p(t('1)'))]);
});

test('line endings and trailing whitespace', () => {
  assert.deepEqual(parseMarkdown('a\r\nb'), [p(t('a'), { type: 'break' }, t('b'))]);
  assert.deepEqual(parseMarkdown('a\rb'), [p(t('a'), { type: 'break' }, t('b'))]);
  assert.deepEqual(parseMarkdown('a   \nb  '), [p(t('a'), { type: 'break' }, t('b'))]);
});

test('empty, whitespace-only and non-string input give an empty document', () => {
  for (const src of ['', ' ', '\n\n', '\t \n']) assert.deepEqual(parseMarkdown(src), [], JSON.stringify(src));
  assert.deepEqual(parseMarkdown(undefined as unknown as string), []);
  assert.deepEqual(parseMarkdown(null as unknown as string), []);
  assert.deepEqual(parseMarkdown(42 as unknown as string), []);
});

// ------------------------------------------------------------------------- inline

const inline = (src: string) => (parseMarkdown(src)[0] as { children: Inline[] }).children;

test('strong, emphasis and code', () => {
  assert.deepEqual(inline('a **b** c'), [t('a '), { type: 'strong', children: [t('b')] }, t(' c')]);
  assert.deepEqual(inline('a *b* c'), [t('a '), { type: 'em', children: [t('b')] }, t(' c')]);
  assert.deepEqual(inline('a `b` c'), [t('a '), { type: 'code', value: 'b' }, t(' c')]);
});

test('nesting: emphasis inside strong, markers inside code stay literal', () => {
  assert.deepEqual(inline('**bold *italic* bold**'), [{ type: 'strong', children: [t('bold '), { type: 'em', children: [t('italic')] }, t(' bold')] }]);
  assert.deepEqual(inline('`**not bold**`'), [{ type: 'code', value: '**not bold**' }]);
  assert.deepEqual(inline('`<script>`'), [{ type: 'code', value: '<script>' }]);
});

test('unclosed or malformed markers are literal', () => {
  for (const src of ['**not closed', '*', '**', '`unclosed', 'a * b * c', '** spaced **', 'a * spaced *', 'a ** b', '****', '***']) {
    assert.deepEqual(inline(src), [t(src)], JSON.stringify(src));
  }
});

test('a backtick pair around a space is a (harmless) code span', () => {
  assert.deepEqual(inline('` `'), [{ type: 'code', value: ' ' }]);
});

test('markers never span lines', () => {
  assert.deepEqual(parseMarkdown('**a\nb**'), [p(t('**a'), { type: 'break' }, t('b**'))]);
});

test('links: allowed addresses become link nodes marked external', () => {
  assert.deepEqual(inline('[docs](https://example.org/a)'), [{ type: 'link', href: 'https://example.org/a', external: true, children: [t('docs')] }]);
  assert.deepEqual(inline('mail [us](mailto:team@example.org)!'), [t('mail '), { type: 'link', href: 'mailto:team@example.org', external: true, children: [t('us')] }, t('!')]);
  assert.deepEqual(inline('[call](tel:+441234567890)')[0], { type: 'link', href: 'tel:+441234567890', external: true, children: [t('call')] });
});

test('link text may be formatted, and a link may sit inside strong', () => {
  assert.deepEqual(inline('[**bold** link](https://x.org)'), [{ type: 'link', href: 'https://x.org', external: true, children: [{ type: 'strong', children: [t('bold')] }, t(' link')] }]);
  assert.deepEqual(inline('**[a](https://x.org)**'), [{ type: 'strong', children: [{ type: 'link', href: 'https://x.org', external: true, children: [t('a')] }] }]);
});

test('links never nest: only one link node results', () => {
  const nodes = JSON.stringify(inline('[a [b](https://x.org)](https://y.org)'));
  assert.equal((nodes.match(/"type":"link"/g) ?? []).length, 1);
});

test('unsafe or unsupported link addresses stay literal, source and all', () => {
  assert.deepEqual(inline('[x](javascript:alert(1))'), [t('[x](javascript:alert(1))')]);
  assert.deepEqual(inline('[x](/relative)'), [t('[x](/relative)')]);
  assert.deepEqual(inline('[x](//evil.example)'), [t('[x](//evil.example)')]);
  assert.deepEqual(inline('[x]( https://example.org)'), [t('[x]( https://example.org)')], 'no trimming: surrounding space means no link');
  assert.deepEqual(inline('[x](data:text/html,<b>)'), [t('[x](data:text/html,<b>)')]);
});

test('incomplete link syntax is literal', () => {
  for (const src of ['[x](', '[x]', '[](https://x.org)', '[x]()', '[x](https://x.org', 'a ] b [ c']) assert.deepEqual(inline(src), [t(src)], src);
});

test('images are not supported: the whole syntax is literal and no node can fetch anything', () => {
  assert.deepEqual(inline('![map](https://example.org/map.png)'), [t('![map](https://example.org/map.png)')]);
  assert.deepEqual(inline('see ![a](javascript:alert(1)) here')[0], t('see ![a](javascript:alert(1)) here'));
  assert.deepEqual(inline('wow!'), [t('wow!')]);
  assert.deepEqual(inline('![not closed'), [t('![not closed')]);
  const json = JSON.stringify(parseMarkdown('![x](https://example.org/a.png) [y](https://example.org/b)'));
  assert.ok(!json.includes('"type":"image"'));
  assert.equal((json.match(/"type":"link"/g) ?? []).length, 1, 'only the real link is a link');
});

test('a parenthesis inside an address ends it early (documented limitation): still safe', () => {
  assert.deepEqual(inline('[w](https://en.wikipedia.org/wiki/Foo_(bar))'), [
    { type: 'link', href: 'https://en.wikipedia.org/wiki/Foo_(bar', external: true, children: [t('w')] }, t(')'),
  ]);
});

test('nesting depth is limited', () => {
  const deep = '**' + '*'.repeat(0) + 'a *b `c` b* a' + '**';
  assert.doesNotThrow(() => parseMarkdown(deep));
  const nested = '**a *b **c *d* c** b* a**';
  assert.doesNotThrow(() => parseMarkdown(nested));
});
