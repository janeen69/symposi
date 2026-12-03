import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeHref } from './links';

test('allowed: absolute https, http, mailto and tel addresses', () => {
  for (const url of [
    'https://example.org/a', 'http://example.org', 'https://example.org:8443/path?q=1#frag', 'HTTPS://EXAMPLE.ORG/A',
    'https://sub.example.co.uk/x', 'https://127.0.0.1/', 'https://example.org?x=1', 'https://example.org#top',
    'mailto:team@example.org', 'mailto:team@example.org?subject=Hello%20there', 'tel:+441234567890', 'tel:+1(800)555-1212',
  ]) assert.equal(safeHref(url), url, url);
});

test('refused: dangerous schemes in every capitalisation', () => {
  for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', 'DATA:text/html;base64,AAAA', 'vbscript:x', 'file:///etc/passwd', 'ftp://example.org', 'blob:https://example.org/x', 'about:blank']) {
    assert.equal(safeHref(url), null, url);
  }
});

test('refused: obfuscated schemes', () => {
  for (const url of [
    'java\tscript:alert(1)', 'java\nscript:alert(1)', 'java\rscript:alert(1)', 'jav&#x09;ascript:alert(1)', '&#106;avascript:alert(1)',
    '\u0001javascript:alert(1)', '\u0000javascript:alert(1)', ' javascript:alert(1)', ' javascript:alert(1)',
    'javascript\u0000:alert(1)', 'javascript&colon;alert(1)', 'javascript%3Aalert(1)', 'jаvascript:alert(1)',
  ]) assert.equal(safeHref(url), null, JSON.stringify(url));
});

test('refused: relative, protocol-relative and scheme-less addresses', () => {
  for (const url of ['//evil.example', '/other-page', '../x', './x', '#top', '?q=1', 'example.org', 'www.example.org', 'page.html', '\\\\evil.example\\share']) {
    assert.equal(safeHref(url), null, url);
  }
});

test('refused: surrounding whitespace, control characters, quotes, brackets, backslash and backtick', () => {
  for (const url of [' https://example.org', 'https://example.org ', 'https://exa mple.org', 'https://example.org/a b', 'https://example.org/\u0007',
    'https://example.org/"onmouseover=alert(1)', "https://example.org/'x", 'https://example.org/<script>', 'https://example.org/>x', 'https://example.org/\\x', 'https://example.org/`x`', 'https://example.org/\u0085', 'https://example.org/ ']) {
    assert.equal(safeHref(url), null, JSON.stringify(url));
  }
});

test('refused: malformed hosts, userinfo look-alikes, IDN without punycode, empty hosts', () => {
  for (const url of ['https://', 'https:///x', 'https://user@evil.example/', 'https://trusted.example@evil.example/', 'https://user:pw@evil.example/',
    'https://exämple.org', 'https://-bad.example', 'https://bad-.example', 'https://a..b.example', 'https://.example.org', 'https://example.org.', 'https://[::1]/', 'https://example.org:99999999/', 'http:/example.org', 'https:example.org']) {
    assert.equal(safeHref(url), null, url);
  }
});

test('refused: malformed mailto and tel', () => {
  for (const url of ['mailto:', 'mailto:a', 'mailto:@b.org', 'mailto:a@', 'mailto:a@b@c', 'mailto:a b@c.org', 'tel:', 'tel:abc', 'tel:12', 'tel:+44 123', 'tel:+44<123>']) {
    assert.equal(safeHref(url), null, url);
  }
});

test('refused: empty, non-string and over-long addresses', () => {
  assert.equal(safeHref(''), null);
  assert.equal(safeHref(undefined as unknown as string), null);
  assert.equal(safeHref(42 as unknown as string), null);
  assert.equal(safeHref('https://example.org/' + 'a'.repeat(2000)), null);
  assert.equal(safeHref('https://example.org/' + 'a'.repeat(1900)) !== null, true);
});

test('the address is returned unchanged: no trimming, decoding or normalising', () => {
  assert.equal(safeHref('HTTPS://Example.ORG/%41'), 'HTTPS://Example.ORG/%41');
});
