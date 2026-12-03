import { safeHref } from './links';
import type { Inline } from './tree';

type Ctx = { budget: number };

/** Failed construct attempts allowed per block; after that the rest is literal text, so unmatched markers cannot make parsing quadratic. */
export const FAILED_ATTEMPT_BUDGET = 2000;
const MAX_DEPTH = 3;

const edgesOk = (s: string) => s.length > 0 && s[0] !== ' ' && s[s.length - 1] !== ' ';

/**
 * One line of inline Markdown: `code`, **strong**, *em*, [text](url). Markers never span lines.
 * Anything that does not form a complete, valid construct stays literal text. Raw HTML,
 * entities and `![image](url)` are plain characters here. Never throws.
 */
export function parseInline(text: string, ctx: Ctx = { budget: FAILED_ATTEMPT_BUDGET }, depth = 0, allowLinks = true): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => { if (buf) { out.push({ type: 'text', value: buf }); buf = ''; } };
  const miss = (literal: string) => { ctx.budget--; buf += literal; };
  const n = text.length;
  let i = 0;

  while (i < n) {
    const c = text[i];
    const live = ctx.budget > 0;

    if (live && c === '`') {
      const j = text.indexOf('`', i + 1);
      if (j > i + 1) { flush(); out.push({ type: 'code', value: text.slice(i + 1, j) }); i = j + 1; continue; }
      miss(c); i++; continue;
    }

    if (live && c === '*' && text[i + 1] === '*') {
      const j = text.indexOf('**', i + 2);
      const inner = j > i + 2 ? text.slice(i + 2, j) : '';
      if (depth < MAX_DEPTH && edgesOk(inner)) {
        flush(); out.push({ type: 'strong', children: parseInline(inner, ctx, depth + 1, allowLinks) }); i = j + 2; continue;
      }
      miss(c); i++; continue;
    }

    if (live && c === '*') {
      const j = text.indexOf('*', i + 1);
      const inner = j > i + 1 ? text.slice(i + 1, j) : '';
      if (depth < MAX_DEPTH && edgesOk(inner)) {
        flush(); out.push({ type: 'em', children: parseInline(inner, ctx, depth + 1, allowLinks) }); i = j + 1; continue;
      }
      miss(c); i++; continue;
    }

    // An image, ![alt](url), is not supported: the whole span is literal text.
    if (live && c === '!' && text[i + 1] === '[') {
      const span = findLinkSpan(text, i + 1);
      if (span) { buf += text.slice(i, span.end + 1); i = span.end + 1; continue; }
      miss(c); i++; continue;
    }

    if (live && c === '[' && allowLinks) {
      const span = findLinkSpan(text, i);
      if (span) {
        const href = safeHref(span.url);
        if (href && depth < MAX_DEPTH) {
          flush(); out.push({ type: 'link', href, external: true, children: parseInline(span.label, ctx, depth + 1, false) });
        } else {
          buf += text.slice(i, span.end + 1); // an unsafe or unsupported link stays literal, source and all
        }
        i = span.end + 1; continue;
      }
      miss(c); i++; continue;
    }

    buf += c; i++;
  }
  flush();
  return out;
}

/** `[label](url)` starting at `start` (the `[`). The label may not contain brackets; the url ends at the first `)`. */
function findLinkSpan(text: string, start: number): { label: string; url: string; end: number } | null {
  const j = text.indexOf('](', start + 1);
  if (j <= start + 1) return null;
  const label = text.slice(start + 1, j);
  if (label.includes('[') || label.includes(']')) return null;
  const m = text.indexOf(')', j + 2);
  if (m <= j + 2) return null;
  return { label, url: text.slice(j + 2, m), end: m };
}
