import type { Document, Inline } from './tree';

// ---- plain text -----------------------------------------------------------------------

function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => {
    switch (n.type) {
      case 'text': case 'code': return n.value;
      case 'break': return '\n';
      case 'strong': case 'em': case 'link': return inlineText(n.children); // no markers, no link address
    }
  }).join('');
}

/** The words only: no markers and no link addresses; paragraphs and headings separated by a blank line, one list item per line. For previews and search. */
export function toPlainText(doc: Document): string {
  return doc.map((b) => (b.type === 'list' ? b.items.map(inlineText).join('\n') : inlineText(b.children))).join('\n\n');
}

// ---- escaped HTML string, for contexts that cannot use templates ------------------------

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

function inlineHtml(nodes: Inline[]): string {
  return nodes.map((n) => {
    switch (n.type) {
      case 'text': return escapeHtml(n.value);
      case 'break': return '<br>';
      case 'code': return `<code>${escapeHtml(n.value)}</code>`;
      case 'strong': return `<strong>${inlineHtml(n.children)}</strong>`;
      case 'em': return `<em>${inlineHtml(n.children)}</em>`;
      case 'link': return `<a href="${escapeHtml(n.href)}" rel="noopener noreferrer nofollow">${inlineHtml(n.children)}</a>`;
    }
  }).join('');
}

/**
 * Renders the tree to a string with EVERY text value and attribute escaped and only the
 * supported elements emitted. Prefer rendering the tree with templates; use this where that is
 * impossible (print, email). The input is a tree, so no organiser text is ever parsed as markup here.
 */
export function toEscapedHtml(doc: Document): string {
  return doc.map((b) => {
    switch (b.type) {
      case 'paragraph': return `<p>${inlineHtml(b.children)}</p>`;
      case 'heading': return `<h${b.level}>${inlineHtml(b.children)}</h${b.level}>`;
      case 'list': { const tag = b.ordered ? 'ol' : 'ul'; return `<${tag}>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join('')}</${tag}>`; }
    }
  }).join('');
}
