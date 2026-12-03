import { FAILED_ATTEMPT_BUDGET, parseInline } from './inline';
import type { Block, Document, Inline } from './tree';

/** Input beyond this is ignored. The database already limits content to 20000 characters; this only bounds work on unvalidated data. */
export const MAX_PARSE_CHARS = 50000;

const HEADING = /^(#{3,4}) (\S.*)$/;
const BULLET = /^[-*] (\S.*)$/;
const NUMBERED = /^\d{1,9}[.] (\S.*)$/;

/**
 * Parses the supported Markdown subset into a tree (see tree.ts). Supported: paragraphs (each line
 * break is a hard break), `###` and `####` headings, `-`/`*` and `1.` lists, and the inline
 * constructs in inline.ts. Everything else (tables, quotes, `#` and `##` headings, rules, nested
 * lists, raw HTML, images) is literal text. Never throws; empty input gives an empty document.
 */
export function parseMarkdown(source: string): Document {
  try {
    if (typeof source !== 'string') return [];
    const lines = source.slice(0, MAX_PARSE_CHARS).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''));
    const doc: Document = [];
    let para: string[] = [];
    let list: { ordered: boolean; items: string[] } | null = null;

    const flushPara = () => {
      if (!para.length) return;
      const ctx = { budget: FAILED_ATTEMPT_BUDGET };
      const children: Inline[] = [];
      para.forEach((line, k) => { if (k > 0) children.push({ type: 'break' }); children.push(...parseInline(line, ctx)); });
      doc.push({ type: 'paragraph', children });
      para = [];
    };
    const flushList = () => {
      if (!list) return;
      const items = list.items.map((item) => parseInline(item));
      doc.push({ type: 'list', ordered: list.ordered, items } as Block);
      list = null;
    };

    for (const line of lines) {
      if (!/\S/.test(line)) { flushPara(); flushList(); continue; }
      const heading = HEADING.exec(line);
      const bullet = BULLET.exec(line);
      const numbered = NUMBERED.exec(line);
      const item = bullet ?? numbered;
      if (heading) {
        flushPara(); flushList();
        doc.push({ type: 'heading', level: heading[1].length as 3 | 4, children: parseInline(heading[2]) });
      } else if (item) {
        flushPara();
        const ordered = !!numbered;
        if (list && list.ordered !== ordered) flushList();
        if (!list) list = { ordered, items: [] };
        list.items.push(item[1]);
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara(); flushList();
    return doc;
  } catch {
    // Defensive: a bug must never take a page down or let raw input through as markup.
    return typeof source === 'string' && source ? [{ type: 'paragraph', children: [{ type: 'text', value: source.slice(0, MAX_PARSE_CHARS) }] }] : [];
  }
}
