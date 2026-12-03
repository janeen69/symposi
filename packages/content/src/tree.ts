/**
 * The parsed form of organiser Markdown. There is NO node type for HTML, images or anything
 * else, so such input can only become `text`. Apps render this tree with templates (Angular
 * interpolation and *ngFor over nodes) and never build markup strings from organiser text.
 */
export type Inline =
  | { type: 'text'; value: string }
  | { type: 'break' }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; value: string }
  /** `href` is always an absolute https, http, mailto or tel URL. `external: true` tells apps to open it with rel="noopener noreferrer". */
  | { type: 'link'; href: string; external: true; children: Inline[] };

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: 3 | 4; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] };

export type Document = Block[];
