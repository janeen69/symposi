# Tasks

Prerequisites already in place: the database foundation and auth, `npm run db:*`, `test:unit`, `test:integration`, the integration harness (including TOTP for AAL2 organisers). No Angular apps exist, so there are no UI tasks and no Playwright flows; the flows are covered by integration tests against the local stack (group 5).

## 1. Database

- [x] 1.1 Define `event_labels` in the Drizzle schema (columns, key and value checks, composite foreign key with cascade, `unique (event_id, key)`, organisation index, select, insert, update and delete policies) and generate the migration; review the SQL and confirm `npm run db:generate` then reports no drift
- [x] 1.2 Add a custom migration with the `before insert or update` trigger (set `updated_by` from `auth.uid()` ignoring client input, reject key, event and organisation changes for end users) and the `updated_at` trigger; verify with `npm run db:reset`
- [x] 1.3 Write pgTAP tests in `supabase/tests/database/009-event-labels.sql` covering every scenario in `specs/content/event-labels/spec.md`: constraints, each role at AAL1 and AAL2 for each operation, sibling event, other organisation, anonymous, draft and archived visibility, revoked membership, recorded editor, immutable key and event, account deletion, event deletion, complete-set read; verify `npm run db:test` passes including the RLS coverage test

## 2. Registry and validation (`packages/domain`)

- [x] 2.1 Add the registry (`LABEL_DEFAULTS` composed from the auth keys), `LabelKey`, key pattern and limits, and `labelParams`; add the `labels.error.*` keys with English defaults; verify the existing label tests still pass and a registry test confirms every auth key keeps its name and default
- [x] 2.2 Implement `validateLabelOverride(key, value)` with reasons `unknown_key`, `empty`, `too_long`, `control_chars`, `bad_placeholder`; verify unit tests cover every scenario in "Override values are validated before saving", including the 2000-character boundary
- [x] 2.3 Add registry self-checks (key format, no key is a prefix of another, non-blank defaults) and a drift test that compares the key pattern and limits with the SQL in `supabase/migrations`; verify each check fails against a deliberately bad entry or altered limit, then passes again

## 3. Resolver and loader (`packages/labels`)

- [x] 3.1 Create the package with `interpolate` (single pass, missing parameters left visible, values never re-expanded) and `createEventLabelResolver(eventId, rows)` (override, default, key; drops rows of other events; ignores unregistered keys); verify unit tests cover every scenario in "Interpolation and plain text", "Resolution order is override, default, key" and "Labels never mix between events"
- [x] 3.2 Implement `buildTranslation` (nested object from the registry plus valid overrides) and `createEventLabelsLoader` (fetch, cache hook, defaults fallback, `source` property, any language returns English); verify unit tests cover every scenario in "The Transloco loader supplies defaults plus the event's overrides", including fetch failure, cached fallback and dotted-key lookup
- [x] 3.3 Run `npm run typecheck`; verify the new package compiles with strict settings and a local structural `TranslocoLoader` type matches the loader's shape

## 4. Repository (`packages/data-access`)

- [x] 4.1 Create the package with `LabelsRepository` (`listOverrides`, `saveOverride`, `resetOverride`): validate against the registry before writing, upsert on `(event_id, key)`, select the affected rows so a silent RLS denial becomes `labels.error.not_allowed`, map failures to `labels.error.*` keys; verify unit tests with a fake client cover success, each validation reason, a denied save and a denied reset
- [x] 4.2 Verify `npm run check:service-role` and `npm run test:unit` still pass with the new packages

## 5. Integration tests (local stack)

- [x] 5.1 Extend the harness with a label-oriented helper (an AAL2 organiser and an attendee for a fresh event); verify a smoke test saves one override through the repository
- [x] 5.2 Test every scenario in `specs/content/event-labels/spec.md` with real sessions through the repository and the loader: organiser save and reset, denied roles, AAL1 editor, sibling event and other organisation, draft visibility, revoked membership, recorded editor, offline fallback to cached rows; verify the suite passes
- [x] 5.3 Test an attendee of two events getting each event's own wording through two loaders, and an unregistered stored key being ignored; verify the suite passes

## 6. Documentation and final checks

- [x] 6.1 Add `packages/labels/CLAUDE.md` (how to add a label, key format, parameters, plain-text rule, how an app registers the loader, the offline cache contract) and update the root `CLAUDE.md` rule and commands; verify each documented command runs as written
- [x] 6.2 Run `npm run db:reset`, `db:test`, `test:unit`, `test:integration`, `typecheck`, `check:service-role`; regenerate DB types and confirm the only diff is the new table; verify all pass
- [x] 6.3 Run `openspec validate add-label-system --strict`; verify it passes

## Workflow follow-up

- Archive the change after review and verify the resulting main specs.
- When the first app registers the loader, confirm it satisfies Transloco's `TranslocoLoader` type and record the result.
