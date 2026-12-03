import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMarkdown } from './markdown';
import { escapeHtml, toEscapedHtml, toPlainText } from './render';

const SRC = '### Title\n\nSome **bold** and a [link](https://example.org/a?x=1&y=2).\n\n- one\n- *two*\n\nLine a\nLine b';

test('plain text: the words only, no markers and no link addresses', () => {
  assert.equal(toPlainText(parseMarkdown(SRC)), 'Title\n\nSome bold and a link.\n\none\ntwo\n\nLine a\nLine b');
});

test('plain text: one list item per line, code kept, empty document is empty', () => {
  assert.equal(toPlainText(parseMarkdown('1. first\n2. second')), 'first\nsecond');
  assert.equal(toPlainText(parseMarkdown('use `npm test` now')), 'use npm test now');
  assert.equal(toPlainText(parseMarkdown('')), '');
  assert.ok(!toPlainText(parseMarkdown('**a** *b* [c](https://x.org) `d`')).match(/[*`\[\]()]|https/));
});

test('plain text keeps literal markup characters as the words they are', () => {
  assert.equal(toPlainText(parseMarkdown('<b>x</b> & more')), '<b>x</b> & more');
});

test('escaped HTML: supported elements only, text escaped, links carry rel', () => {
  const html = toEscapedHtml(parseMarkdown(SRC));
  assert.equal(
    html,
    '<h3>Title</h3><p>Some <strong>bold</strong> and a <a href="https://example.org/a?x=1&amp;y=2" rel="noopener noreferrer nofollow">link</a>.</p>' +
      '<ul><li>one</li><li><em>two</em></li></ul><p>Line a<br>Line b</p>',
  );
});

test('escaped HTML: ordered lists, headings, code', () => {
  assert.equal(toEscapedHtml(parseMarkdown('#### Sub\n\n1. a\n2. b\n\n`x < y`')), '<h4>Sub</h4><ol><li>a</li><li>b</li></ol><p><code>x &lt; y</code></p>');
});

test('escaped HTML: <, >, &, quotes and apostrophes in text are escaped', () => {
  assert.equal(toEscapedHtml(parseMarkdown('<script>alert("x") & \'y\'</script>')), '<p>&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;</p>');
});

test('escaped HTML: link text and code text cannot break out of their element', () => {
  const html = toEscapedHtml(parseMarkdown('[a"onmouseover="alert(1)](https://x.org) `"><img src=x onerror=alert(1)>`'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&quot;onmouseover=&quot;alert(1)'));
  assert.ok(html.includes('<code>&quot;&gt;&lt;img src=x onerror=alert(1)&gt;</code>'));
});

test('escapeHtml is complete for the five dangerous characters', () => {
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(escapeHtml('plain'), 'plain');
});

test('rendering an empty document gives empty strings', () => {
  assert.equal(toEscapedHtml([]), '');
  assert.equal(toPlainText([]), '');
});
