# Tasks

Prerequisites already in place: the database foundation, auth, the label system, `npm run db:*`, `test:unit`, `test:integration` and its harness (AAL2 organisers, attendees, sibling events). No Angular apps exist, so there are no UI tasks and no Playwright flows; the flows are covered by integration tests against the local stack (group 5).

## 1. Database

- [x] 1.1 Add a shared TypeScript policy builder and define `faq_groups`, `faq_entries`, `venues` and `info_pages` in the Drizzle schema (columns, checks, composite foreign keys with cascade, unique indexes, select, insert, update and delete policies including the entry-and-group rule); generate the migration, review the SQL and confirm `npm run db:generate` then reports no drift
- [x] 1.2 Add a custom migration with `private.guard_event_content()` (record `updated_by` from the caller, ignore client input, reject event and organisation changes) and the `updated_at` triggers on all four tables; verify with `npm run db:reset`
- [x] 1.3 Write pgTAP tests in `supabase/tests/database/010-event-content.sql` for the shared rules of `specs/content/event-content/spec.md`, run against all four tables: every role at AAL1 and AAL2 for every operation, sibling event, other organisation, anonymous, draft rows, draft and archived events, revoked membership, ordering, provenance, immutability, cascades, blank and over-long text; verify `npm run db:test` passes including the RLS coverage test
- [x] 1.4 Write pgTAP tests in `supabase/tests/database/011-faq-venues-pages.sql` for the type-specific rules of the faq, venues and info-pages specs: group and venue title uniqueness (case and spacing), entry and group in different events, moving entries, entry visible only with its published group, group deletion cascade, every valid and invalid slug; verify `npm run db:test` passes

## 2. Validators and label keys (`packages/domain`)

- [x] 2.1 Add `CONTENT_LIMITS`, `SLUG_PATTERN`, `validatePlainText`, `validateMarkdownSource` and `validateSlug` (reasons `empty`, `too_long`, `control_chars`, `line_breaks`, `bad_slug`); verify unit tests cover each reason and every limit at its boundary, counting characters like the database
- [x] 2.2 Register the label keys for the FAQ, venues and information pages headings and empty states and the `content.error.*` keys with English defaults; verify the registry self-check and the existing label tests pass
- [x] 2.3 Add a drift test comparing `CONTENT_LIMITS` and `SLUG_PATTERN` with the CHECK constraints in `supabase/migrations`; verify it fails against an altered limit and an altered pattern, then passes again

## 3. Rich text and content helpers (`packages/content`)

- [x] 3.1 Create the package with the tree types and the block parser (paragraphs with hard line breaks, `###` and `####` headings, unordered and ordered lists, everything else literal); verify unit tests cover every construct and every unsupported construct staying literal
- [x] 3.2 Implement the inline parser (strong, em, code, links) with strict absolute-URL checking and the failed-attempt budget; verify unit tests cover each construct, unclosed markers, allowed and refused schemes, obfuscated schemes, relative and protocol-relative addresses, and that images never produce nodes
- [x] 3.3 Implement `toPlainText`, `toEscapedHtml`, `buildFaqTree` and `sortContent`; verify unit tests cover escaping of text and attribute values, link `rel` attributes, list lines in plain text, ordering ties and the FAQ tree with empty groups
- [x] 3.4 Add the XSS corpus test (script and handler tags, entities, `javascript:` variants, attribute injection, protocol-relative links, nested markers) asserting no node outside the supported set and no HTML in the escaped output, plus pathological-input tests (10000 repeated `*`, `[`, `(`, backticks) with a time bound; verify they pass and fail when the failed-attempt budget is removed
- [x] 3.5 Run `npm run typecheck`; verify the new package compiles with strict settings

## 4. Repository (`packages/data-access`)

- [x] 4.1 Implement `ContentRepository.listContent(eventId)` (four ordered reads returning one set) and the shared internals (error mapping for 42501, 23505 and others to `content.error.*`, delete and update zero-row handling); verify unit tests with a fake client cover success, a denied read and a thrown failure
- [x] 4.2 Implement create, update and delete for FAQ groups, FAQ entries, venues and info pages, `setPublished` and `reorder`, validating with the `packages/domain` validators before sending; verify unit tests cover each validation reason sending nothing, duplicate title and slug mapping, a denied write, a reorder issuing sequential updates, and that the client never sends `updated_by`
- [x] 4.3 Verify `npm run check:service-role` and `npm run test:unit` still pass

## 5. Integration tests (local stack)

- [x] 5.1 Add a harness helper that creates content rows for a fresh event and a smoke test that an AAL2 editor creates and publishes a venue through the repository and an attendee reads it; verify it passes
- [x] 5.2 Test the shared rules through the repository and real sessions for all four content types: each role, AAL1 editor, sibling event, other organisation, anonymous, draft rows, draft and archived events, revoked membership, publish and unpublish, reorder, recorded editor, immutable event, account and event deletion, complete-set read with replacement and offline fallback; verify the suite passes
- [x] 5.3 Test the FAQ and information page specifics end to end: group and entry visibility, moving entries, group deletion, duplicate titles and slugs through the repository; verify the suite passes
- [x] 5.4 Test that markup written by an organiser (script tags, event handlers, `javascript:` links, images) is stored unchanged, read by an attendee and parsed into a tree with only text nodes and no unsafe link; verify the suite passes and that mutating the parser to output a link for `javascript:` makes it fail

## 6. Documentation and final checks

- [x] 6.1 Write `packages/content/CLAUDE.md` (the supported Markdown, the rule to render the tree with templates and never with `innerHTML`, how to add a content field, the offline contract) and update the root `CLAUDE.md`; verify each documented command runs as written
- [x] 6.2 Run `npm run db:reset`, `db:test`, `test:unit`, `test:integration` (with the functions server running), `typecheck`, `check:service-role`; regenerate DB types and confirm the only diff is the new tables; verify all pass
- [x] 6.3 Run `openspec validate add-event-content-pages --strict`; verify it passes

## Workflow follow-up

- Archive the change after review and verify the resulting main specs.
- When the first app renders content, review that it renders the tree with templates and never with `[innerHTML]`, and record the result.
