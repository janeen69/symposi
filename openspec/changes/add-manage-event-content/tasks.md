## 1. Database

- [ ] 1.1 Confirm no schema or policy change is needed (all four content tables and `event_labels` already have RLS and write rules). Record "no migration"; do not generate one.

## 2. Tests (pgTAP)

- [ ] 2.1 Check the existing pgTAP files prove, per table, that editors and owners (AAL2) write, viewers and AAL1 sessions do not, and that organisers of another event or organisation cannot write or move rows across events; add a case only where one is missing, never loosen one.

## 3. Domain and labels

- [ ] 3.1 Add `packages/domain/src/labels/manage.ts` with `manage.*` keys and English defaults (menu entries, area headings, buttons, confirmations, empty states, the slug-rename note) and `faq.manage.group_hidden`; register them and update the registry tests.
- [ ] 3.2 Add a helper that lists the attendee-facing label keys (all keys except `manage.*` and `shell.manage.*`) and tests for it, including that a new `manage.*` key is excluded.

## 4. Shared pieces

- [ ] 4.1 Move the menu entry type to one shared place in `packages/ui` and give `ManageShellComponent` an `entries` input and `activeId` (configured entries, "Your events" and "Sign out" last as actions), keeping the split pane from 1024px and the read-only notice. Update its tests.
- [ ] 4.2 In `packages/angular-core`, add `ContentEditorStore` (load, save, publish, move, remove, in-flight guard, re-read after write, empties on event change, ignores late answers) and `EditingStore` (`canEdit` from memberships). Unit-test, including that a refusal maps to the not-allowed label and that a failed save keeps its error without losing state.

## 5. UI: manage app

- [ ] 5.1 Make `e/:slug` a parent route with lazy children `''`, `pages`, `pages/new`, `pages/:id`, `faq`, `venues`, `wording` and `**`; add the menu config with icons (`addIcons`); render a `router-outlet` in the shell page. Update the route and shell tests.
- [ ] 5.2 Build the overview page (summary counts and links to each area).
- [ ] 5.3 Build the information pages list and editor: title, slug, Markdown body with count and preview, publish toggle, reorder buttons, delete with confirmation, validation by label key.
- [ ] 5.4 Build the FAQ screen: groups and entries, create, edit, move entry, publish, reorder, delete group with confirmation naming the entry count, and the hidden-group notice.
- [ ] 5.5 Build the venues list and editor: name, address as literal text, Markdown notes, publish, reorder, delete with confirmation.
- [ ] 5.6 Build the Wording screen: attendee-facing keys with default and override, placeholder hints, inline edit and reset, changed-only filter.
- [ ] 5.7 Hide edit controls for viewers and show the read-only notice; show `shell.offline.title` when offline while keeping typed text.
- [ ] 5.8 Component tests per screen: populated, empty, viewer read-only, validation errors by label key, failed save keeps text, double submit sends one request, hostile text stays literal in preview and lists.
- [ ] 5.9 Confirm no `innerHTML` or `bypassSecurityTrust*` in the new code, and that `npm run check:bundles` and the manage production build pass; if the manage initial bundle exceeds its 1 MB limit, stop and ask before changing the budget.

## 6. UI: attendee app

- [ ] 6.1 No attendee change. Confirm attendee tests and build still pass.

## 7. End-to-end (Playwright)

- [ ] 7.1 An editor (AAL2) creates, edits, publishes, reorders and deletes a page, a FAQ group with entries (including moving an entry) and a venue; the attendee app then shows the published ones in order and none of the unpublished.
- [ ] 7.2 A hostile body, answer, notes and address are shown as literal text in manage previews and in the attendee app, and nothing runs.
- [ ] 7.3 Validation: a bad slug, a blank title and a duplicate slug or group title show their label keys and save nothing.
- [ ] 7.4 A viewer sees all rows read-only with no controls, and a write sent by an altered client is refused by the database.
- [ ] 7.5 An organiser of another organisation gets the not-found state for an event they do not manage; an AAL1 session cannot reach the editors.
- [ ] 7.6 Wording: an editor overrides `faq.title`, the attendee app shows it after a label refresh, and reset restores the default; placeholder and blank errors show their label keys.
- [ ] 7.7 Update the existing manage e2e tests for the new menu entries.

## 8. Docs and finish

- [ ] 8.1 Update `CLAUDE.md` "Where things live" for the manage screens and stores.
- [ ] 8.2 Run lint, unit, pgTAP and Playwright tests, `nx run-many -t build lint test typecheck`, `check:service-role`, `check:bundles`; regenerate DB types (expect no diff); run `openspec validate add-manage-event-content --strict`.
