# packages/content

Safe handling of organiser-written text: parses the supported Markdown into a **tree** (never HTML)
and renders that tree safely, plus ordering helpers for per-event content. Specs:
`openspec/specs/content/` (`event-content`, `faq`, `venues`, `info-pages`, `rich-text`). Nothing here
decides access: the database does, through RLS on `faq_groups`, `faq_entries`, `venues`, `info_pages`.

## The rule that keeps attendees safe

Organiser text is shown to every attendee. **Render the tree with templates. Never bind organiser text
with `[innerHTML]`, `bypassSecurityTrust*`, `DomSanitizer` shortcuts or any markup string.** The parser
has no node type for HTML, images or anything else, so hostile input can only become `text`; there is
nothing to sanitise, but only if the tree is rendered as a tree. Plain-text fields (titles, venue name,
address, question) are rendered as text with normal interpolation.

```ts
const doc = parseMarkdown(entry.answerMd);          // Document = Block[]
```

```html
<!-- Angular sketch: a component per node kind, all text through interpolation -->
@for (block of doc; track $index) {
  @switch (block.type) {
    @case ('paragraph') { <p><app-inline [nodes]="block.children" /></p> }
    @case ('heading')   { @if (block.level === 3) { <h3>…</h3> } @else { <h4>…</h4> } }
    @case ('list')      { <!-- ul/ol with li per item --> }
  }
}
<!-- links: <a [href]="node.href" rel="noopener noreferrer" target="_blank">{{ text }}</a> -->
```

For contexts that cannot use templates (print, email) use `toEscapedHtml(doc)`: every text value and
attribute is escaped and links carry `rel="noopener noreferrer nofollow"`. For previews and search use
`toPlainText(doc)`.

## Supported Markdown

| Syntax | Result |
|---|---|
| blank-line separated text; each line break | paragraphs; hard line breaks |
| `### x`, `#### x` | headings (levels 3 and 4 only) |
| `- x`, `* x`, `1. x` | one-level lists |
| `**bold**`, `*italic*`, `` `code` `` | strong, emphasis, code |
| `[text](https://…)` | link, only for absolute `https`, `http`, `mailto`, `tel` addresses |

Everything else is literal text: raw HTML, entities (`&lt;` stays `&lt;`), images (`![]()`), tables,
quotes, `#` and `##` headings, rules, nested lists, bare URLs, backslash escapes. Links are matched
strictly: no surrounding spaces, no control characters, no quotes or angle brackets, no userinfo in the
host, no trimming or decoding. Known limits: a `)` inside an address ends the link early, and a
literal `*pair*` cannot be escaped. Both fail safe (literal text).

Open links with `rel="noopener noreferrer"`; every link node has `external: true` to remind you.

## Content helpers

- `sortContent(rows)`: order by `sortOrder`, then `createdAt`, then `id` (ties are allowed and stable).
- `buildFaqTree(groups, entries)`: groups with their entries, both in reading order; empty groups kept; entries of a missing group dropped.

## Adding a content field or type

1. Add the column and its CHECK limit in `packages/db/src/schema/` and the limit to `CONTENT_LIMITS` in `packages/domain/src/content.ts` (a unit test compares the limits with the migration SQL).
2. Add the field to `CONTENT_FIELDS` so the repository validates it before sending.
3. Add the field to the kind's config in `packages/data-access/src/content-repository.ts`.
4. A new content TABLE must reuse `contentColumns`, `contentConstraints` and `contentPolicies` (`packages/db/src/schema/content-policies.ts`) and gets the guard trigger; add it to the generated cases in `supabase/tests/database/010-event-content.sql`.
5. Markdown fields are rendered through this package; plain-text fields are rendered as text.

## Offline contract (for `packages/offline`)

The cacheable unit is one event's complete visible content, read by `ContentRepository.listContent` in
four parallel requests and **replaced wholesale** on every successful pull, so unpublished or deleted rows
vanish with no tombstones. Every row has `updatedAt` for staleness. After access is revoked a pull
returns four empty lists; the offline layer clears the event from the membership signal, not from an
empty result (an empty result also means "nothing published yet").

## Editing content (for apps/manage)

`ContentRepository` returns `{ ok: false, labelKey }` on failure; show the label through the label
resolver. New rows start as drafts; publish with `setPublished`. `reorder` is not atomic (sequential
updates): an interrupted reorder leaves a valid but mixed order that can simply be redone. Deleting a
group deletes its entries: ask for confirmation first.

## Tests

`npm run test:unit` covers the parser, the link checker (including obfuscated schemes), the renderers,
an XSS corpus of 100+ vectors, seeded fuzzing and pathological input. `npm run db:test` covers the
tables and RLS. `npm run test:integration` runs the repository end to end with real sessions, including
hostile text from organiser to attendee.
