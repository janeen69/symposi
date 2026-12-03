// Organiser text is shown to every attendee, so these tests are the safety net for the whole
// content feature. Whatever is typed, the parser must yield only the supported nodes, links must
// be absolute and allow-listed, and the escaped rendering must contain only supported elements.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAILED_ATTEMPT_BUDGET } from './inline';
import { safeHref } from './links';
import { MAX_PARSE_CHARS, parseMarkdown } from './markdown';
import { toEscapedHtml, toPlainText } from './render';
import type { Block, Document, Inline } from './tree';

// ---------------------------------------------------------------- structural assertions

function checkInline(nodes: Inline[], where: string, inLink = false) {
  for (const n of nodes) {
    switch (n.type) {
      case 'text': case 'code':
        assert.deepEqual(Object.keys(n).sort(), ['type', 'value'], `${where}: ${n.type} has only type and value`);
        assert.equal(typeof n.value, 'string');
        break;
      case 'break':
        assert.deepEqual(Object.keys(n), ['type']);
        break;
      case 'strong': case 'em':
        assert.deepEqual(Object.keys(n).sort(), ['children', 'type']);
        checkInline(n.children, where, inLink);
        break;
      case 'link':
        assert.equal(inLink, false, `${where}: links never nest`);
        assert.deepEqual(Object.keys(n).sort(), ['children', 'external', 'href', 'type']);
        assert.equal(n.external, true);
        assert.equal(safeHref(n.href), n.href, `${where}: link ${JSON.stringify(n.href)} must pass the address check`);
        checkInline(n.children, where, true);
        break;
      default:
        assert.fail(`${where}: unsupported inline node ${JSON.stringify(n)}`);
    }
  }
}

function checkTree(doc: Document, where: string) {
  assert.ok(Array.isArray(doc));
  for (const b of doc as Block[]) {
    switch (b.type) {
      case 'paragraph': checkInline(b.children, where); break;
      case 'heading': assert.ok(b.level === 3 || b.level === 4); checkInline(b.children, where); break;
      case 'list': assert.equal(typeof b.ordered, 'boolean'); b.items.forEach((i) => checkInline(i, where)); break;
      default: assert.fail(`${where}: unsupported block ${JSON.stringify(b)}`);
    }
  }
}

const ALLOWED_TAG = /^(<\/?(p|h3|h4|ul|ol|li|strong|em|code|a)>|<br>|<a href="[^"<>]*" rel="noopener noreferrer nofollow">)$/;
function checkHtml(html: string, where: string) {
  const tags = html.match(/<[^>]*>/g) ?? [];
  for (const tag of tags) assert.match(tag, ALLOWED_TAG, `${where}: unexpected tag ${tag}`);
  const text = html.replace(/<[^>]*>/g, '');
  assert.ok(!/[<>]/.test(text), `${where}: raw angle bracket outside a tag`);
  for (const a of html.matchAll(/<a href="([^"]*)"/g)) {
    const href = a[1].replace(/&amp;/g, '&');
    assert.equal(safeHref(href), href, `${where}: link address must pass the check`);
  }
}

function checkAll(src: string) {
  const doc = parseMarkdown(src);
  const label = JSON.stringify(src).slice(0, 80);
  checkTree(doc, label);
  checkHtml(toEscapedHtml(doc), label);
  assert.equal(typeof toPlainText(doc), 'string');
  return doc;
}

// ------------------------------------------------------------------------- the corpus

const CORPUS = [
  // raw HTML and handlers
  '<script>alert(1)</script>', '<SCRIPT SRC=//evil.example/x.js></SCRIPT>', '<img src=x onerror=alert(1)>', '<svg onload=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>', '<a href="javascript:alert(1)">click</a>', '<body onload=alert(1)>', '"><script>alert(1)</script>',
  "'><script>alert(1)</script>", '</p><script>alert(1)</script>', '<style>@import "http://evil.example/x.css";</style>',
  '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">', '<object data="javascript:alert(1)"></object>', '<form action="javascript:alert(1)"><input type=submit></form>',
  '<input autofocus onfocus=alert(1)>', '<details open ontoggle=alert(1)>', '<math><mi xlink:href="javascript:alert(1)">x</mi></math>', '<link rel=stylesheet href=//evil.example/x.css>',
  '<img src="https://evil.example/tracking.png">', '<base href="//evil.example/">', '<!-- --><script>alert(1)</script>', '<![CDATA[<script>alert(1)</script>]]>',
  // entities and encodings
  '&lt;script&gt;alert(1)&lt;/script&gt;', '&#60;script&#62;alert(1)', '&#x3C;script&#x3E;alert(1)', '&amp;lt;b&amp;gt;', 'jav&#x09;ascript:alert(1)', '&#106;avascript:alert(1)', '%3Cscript%3Ealert(1)%3C/script%3E',
  // Markdown links with dangerous or odd addresses
  '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x](java\tscript:alert(1))', '[x](java\nscript:alert(1))', '[x](\u0001javascript:alert(1))', '[x](data:text/html,<script>alert(1)</script>)',
  '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)', '[x](vbscript:msgbox(1))', '[x](//evil.example)', '[x](\\\\evil.example\\share)', '[x](/relative)', '[x](#top)', '[x](file:///etc/passwd)',
  '[x]( https://example.org)', '[x](https://example.org "title")', '[x](https://example.org" onmouseover="alert(1))', "[x](https://example.org/' onmouseover='alert(1))",
  '[x](https://example.org/<script>)', '[x](https://trusted.example@evil.example/)', '[x](https://exa​mple.org)', '[x](https://example.org/‮evil)',
  '[a](https://x.org)[b](javascript:alert(1))', '[[a](javascript:alert(1))](https://x.org)', '[<script>alert(1)</script>](https://x.org)',
  '[a" onmouseover="alert(1)](https://x.org)', '[`x`](javascript:alert(1))', '[**x**](javascript:alert(1))',
  // images, autolinks, reference links: none are supported
  '![x](javascript:alert(1))', '![x](https://evil.example/track.png)', '![](x)', '![a](b)[c](d)', '<https://evil.example>', 'https://evil.example/auto', '[ref]: javascript:alert(1)', '[ref][1]\n\n[1]: javascript:alert(1)',
  // formatting that wraps HTML or code
  '**<script>alert(1)</script>**', '*<img src=x onerror=alert(1)>*', '`<script>alert(1)</script>`', '`" onmouseover="alert(1)`', '`>`<img src=x onerror=alert(1)>`',
  '- <script>alert(1)</script>', '1. <img src=x onerror=alert(1)>', '### <img src=x onerror=alert(1)>', '#### [x](javascript:alert(1))',
  // odd characters
  'a\u0000b', '\u0000', '\u001b[31mred', '﻿**bold**', 'a b', '‮**x**', '\\*not bold\\*', '\\<script\\>',
  // structure abuse
  '- a\n  - <script>', '> <script>alert(1)</script>', '| <script> |\n|---|', '    <script>alert(1)</script>', '***bold italic*** <b>',
  // further evasion shapes: nested tags, encoded schemes, style and noscript tricks, links inside formatting
  '<scr<script>ipt>alert(1)</scr</script>ipt>', '<IMG """><SCRIPT>alert("XSS")</SCRIPT>">', '<a href=javascript&colon;alert(1)>x</a>', '[x](javascript&colon;alert(1))',
  '[x](&#x6A;avascript:alert(1))', '[x](https://example.org/%0d%0aSet-Cookie:x=1)', '[x](https://example.org/a)\u0000[y](javascript:1)', '<div style="background:url(javascript:alert(1))">x</div>',
  '<svg><script>alert(1)</script></svg>', '<noscript><p title="</noscript><img src=x onerror=alert(1)>">', '[click]( javascript:alert(1))', '[x](https://example.org)\n[y](javascript:alert(1))',
  '`` ` ``<script>', '**[x](javascript:alert(1))**', '*[x](data:text/html,x)*', '[x](tel:+1<script>)', '[x](mailto:a@b.org"onclick="alert(1))', '1. [x](javascript:alert(1))',
  '[x](https://example.org/ )', '[x](https://example.org\u0000.evil)',
  // digit-only and symbol-only payloads after a dangerous scheme (catch a checker that tests only the scheme)
  '[x](javascript:123)', '[x](javascript:+1+2)', '[x](javascript:1;2;3)', '[x](vbscript:123)', '[x](data:123)',
];

test('every corpus entry parses to supported nodes only and renders to supported elements only', () => {
  assert.ok(CORPUS.length >= 90, 'the corpus is substantial');
  for (const src of CORPUS) checkAll(src);
});

test('dangerous text survives only as inert text, code or literal source', () => {
  const doc = checkAll('<script>alert(1)</script> and [x](javascript:alert(1))');
  const html = toEscapedHtml(doc);
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('[x](javascript:alert(1))'));
  assert.ok(!/<a /.test(html), 'no link was created');
});

test('the only links that survive the corpus are allow-listed absolute addresses', () => {
  for (const src of CORPUS) {
    const json = JSON.stringify(parseMarkdown(src));
    for (const m of json.matchAll(/"href":"((?:[^"\\]|\\.)*)"/g)) {
      assert.match(JSON.parse(`"${m[1]}"`), /^(https?:\/\/|mailto:|tel:)/i, JSON.stringify(src));
    }
  }
});

test('a real link next to dangerous ones still works', () => {
  const doc = checkAll('[good](https://example.org/ok) [bad](javascript:alert(1)) [also good](mailto:a@example.org)');
  const hrefs = JSON.stringify(doc).match(/"href":"[^"]*"/g);
  assert.deepEqual(hrefs, ['"href":"https://example.org/ok"', '"href":"mailto:a@example.org"']);
});

test('HTML-looking input comes back verbatim in the plain-text projection', () => {
  assert.equal(toPlainText(parseMarkdown('<b>x</b> &amp; <script>')), '<b>x</b> &amp; <script>');
});

// ----------------------------------------------------------------------------- fuzzing

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('seeded fuzzing over the dangerous tokens never produces an unsafe tree or unsafe HTML', () => {
  const tokens = ['*', '**', '`', '[', ']', '(', ')', '![', '](', '\n', '\n\n', '- ', '* ', '1. ', '### ', '#### ', '# ', '<', '>', '<script>', '&', '&lt;', '"', "'", '\\', '#', ' ', '\t',
    'javascript:', 'JaVaScRiPt:', 'https://x.org', 'http://x.org/a?b=c&d=e', 'mailto:a@b.org', 'tel:+4412345', 'data:', '//evil', 'a', 'b', 'Z9', '\u0000', '‮', '😀'];
  const rand = mulberry32(20261203);
  for (let i = 0; i < 6000; i++) {
    const length = 1 + Math.floor(rand() * 40);
    let src = '';
    for (let k = 0; k < length; k++) src += tokens[Math.floor(rand() * tokens.length)];
    checkAll(src);
  }
});

// ------------------------------------------------------------- pathological input

const N = MAX_PARSE_CHARS; // the parser's own cap; the database allows 20000
const nodeCount = (doc: Document) => JSON.stringify(doc).split('"type"').length - 1;

function timed(name: string, src: string, limitMs = 1000) {
  const start = performance.now();
  const doc = parseMarkdown(src);
  const html = toEscapedHtml(doc);
  const ms = performance.now() - start;
  assert.ok(ms < limitMs, `${name}: took ${Math.round(ms)}ms (limit ${limitMs}ms)`);
  checkTree(doc, name);
  assert.ok(typeof html === 'string');
  assert.ok(nodeCount(doc) <= src.length + 2, `${name}: output size is bounded by the input`);
  return doc;
}

test('unmatched markers in any quantity are parsed quickly and kept as literal text', () => {
  for (const [name, unit] of [['asterisks', '*'], ['open brackets', '['], ['parentheses', '('], ['backticks', '`'], ['bangs', '!'], ['image openers', '!['], ['half links', '[a]('], ['link starts', '[x'], ['underscores', '_'], ['hashes', '#']] as const) {
    const src = unit.repeat(Math.floor(N / unit.length));
    const doc = timed(name, src);
    if (name !== 'hashes') assert.equal(toPlainText(doc), src, `${name}: nothing was lost`);
  }
});

test('structured pathological input is parsed quickly', () => {
  timed('many list items', '- a\n'.repeat(Math.floor(N / 4)));
  timed('many paragraphs', 'a\n\n'.repeat(Math.floor(N / 3)));
  timed('many headings', '### h\n'.repeat(Math.floor(N / 6)));
  timed('many breaks', 'a\n'.repeat(Math.floor(N / 2)));
  timed('alternating strong', '**a'.repeat(Math.floor(N / 3)));
  timed('alternating em', '*a'.repeat(Math.floor(N / 2)));
  timed('nested openers', '**'.repeat(Math.floor(N / 4)) + 'a' + '**'.repeat(Math.floor(N / 4)));
  timed('many valid links', '[a](https://x.org) '.repeat(Math.floor(N / 19)));
  timed('many unsafe links', '[a](javascript:x) '.repeat(Math.floor(N / 18)));
  timed('one huge word', 'a'.repeat(N));
  timed('one huge line of mixed markers', '*`[!(]a\n- '.repeat(Math.floor(N / 10)));
});

test('input beyond the cap is ignored rather than processed', () => {
  const doc = parseMarkdown('a'.repeat(MAX_PARSE_CHARS) + '<script>alert(1)</script>');
  assert.ok(!JSON.stringify(doc).includes('script'));
});

test('the failed-attempt budget is real: once spent, later constructs stay literal', () => {
  // Timing cannot prove this (indexOf is fast), so check the behaviour the budget causes:
  // FAILED_ATTEMPT_BUDGET unmatched '[' each burn one attempt, and the '**bold**' after them is then not attempted.
  const src = '[ '.repeat(FAILED_ATTEMPT_BUDGET + 50) + '**bold**';
  const doc = parseMarkdown(src);
  checkTree(doc, 'budget');
  assert.ok(!JSON.stringify(doc).includes('"strong"'), 'after the budget is spent the rest is literal text');
  assert.equal(toPlainText(doc), src, 'and nothing is lost');
  // Below the budget the same construct is parsed, so the check above is about the budget and not the input.
  assert.ok(JSON.stringify(parseMarkdown('[ '.repeat(10) + '**bold**')).includes('"strong"'));
  assert.ok(Number.isFinite(FAILED_ATTEMPT_BUDGET) && FAILED_ATTEMPT_BUDGET > 0 && FAILED_ATTEMPT_BUDGET <= 10000);
});

test('weird values never throw', () => {
  for (const v of [undefined, null, 0, 1, {}, [], Symbol.iterator, () => 1, NaN, true]) {
    assert.doesNotThrow(() => parseMarkdown(v as unknown as string));
    assert.deepEqual(parseMarkdown(v as unknown as string), []);
  }
});
