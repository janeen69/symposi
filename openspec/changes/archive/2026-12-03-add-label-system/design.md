# Design

## Context

The only labels today are the 11 `auth.*` keys in `packages/domain/src/labels/auth.ts`, with English defaults and a unit test that every `auth.*` key mentioned in a spec exists. Nothing stores overrides. `packages/data-access` and the apps do not exist, and CLAUDE.md requires every Supabase call to go through `packages/data-access`. The database already provides what this change needs for access control: `private.is_organiser(event, min)` (AAL2 enforced), the `events` visibility policies, `private.set_updated_at()` and the `auth.uid()` guard pattern. See proposal.md for scope and the existing specs for roles.

## Goals / Non-Goals

**Goals:**
- One place that defines every label and default, one table for overrides, one resolver, one loader.
- Behaviour fully testable without Angular.

**Non-Goals:**
- Angular, Transloco itself (the loader is structurally compatible and installed with the apps), UI, offline cache implementation, other languages.

## Decisions

### 1. Defaults live in code; the database holds only overrides
The registry is the source of truth for keys and defaults, so a release changes defaults without a data migration and the database cannot drift from the code. The database therefore accepts any well-formed key (older and newer app versions coexist); the repository rejects unregistered keys on write and the resolver ignores them on read. Alternative rejected: a `labels` table seeded per event, which copies every default into every event and needs a migration whenever a key is added.

### 2. Table `public.event_labels`

| Column | Notes |
|---|---|
| `id` uuid pk | |
| `organisation_id` uuid not null | tenant column |
| `event_id` uuid not null | tenant column |
| `key` text not null | check: `^[a-z][a-z0-9_]*([.][a-z][a-z0-9_]*)+$` (`[.]` rather than an escaped dot) and at most 100 characters |
| `value` text not null | check: contains at least one non-whitespace character (not `btrim`, which strips only spaces), at most 2000 characters |
| `updated_by` uuid null | fk `auth.users` on delete set null |
| `created_at`, `updated_at` timestamptz | `updated_at` by `private.set_updated_at()` |

Constraints and indexes: composite fk `(organisation_id, event_id)` to `events (organisation_id, id)` on delete cascade; `unique (event_id, key)` (also serves the per-event read); index on `organisation_id`. A unit test compares the key pattern and limits in the migration with `packages/domain`, so they cannot drift.

**RLS** (enabled; every operation has an explicit policy):

| Operation | Policy |
|---|---|
| select | `exists (select 1 from public.events e where e.id = event_id)`: read what the caller may already see of the event, evaluated as the caller, so labels follow event visibility exactly (organisers at AAL2 at any status; attendees and speakers when published or live) |
| insert | `private.is_organiser(event_id, 'organiser_editor')` |
| update | `using` and `with check`: same |
| delete | `using`: same |

No policy for `anon`. Reusing the events policy for reads means a future change to event visibility applies to labels automatically; the tests pin today's behaviour.

**Triggers** (`before insert or update`): for end users (`auth.uid()` not null) set `updated_by := auth.uid()`, ignoring any supplied value, and on update reject any change to `key`, `event_id` or `organisation_id` (errcode 42501). Contexts with no end user (migrations, privileged server code) are exempt, as for `events`.

### 3. Data paths
Everything uses supabase-js under RLS through `LabelsRepository`; there is no Edge Function, no privileged connection and no `service_role`. Because RLS hides rows rather than failing, an `update` or `delete` the caller may not perform matches zero rows with no error; the repository selects the affected rows and, when a delete matched none, re-reads the key: if the override still exists the delete was denied (`labels.error.not_allowed`), otherwise there was nothing to reset and it succeeds as a no-op. Limit: a caller who cannot read the override (an organiser at AAL1, an organiser of another event) cannot tell "denied" from "nothing there", so they also get the no-op; nothing is removed and nothing is revealed, and an authorised editor always sees the rows the UI offers to reset. Saving uses `upsert(..., { onConflict: 'event_id,key' })`, which needs both the insert and update policies to pass.

### 4. Packages

| Package | Contents |
|---|---|
| `packages/domain` | `LABEL_DEFAULTS` (auth keys plus a new `labels.error.*` group), `LabelKey`, key pattern and limits, `labelParams(key)`, `validateLabelOverride(key, value)`, registry self-checks |
| `packages/labels` (new) | `interpolate`, `createEventLabelResolver(eventId, rows)`, `buildTranslation(overrides)` (nested object), `createEventLabelsLoader({ eventId, fetchOverrides, cache? })` |
| `packages/data-access` (new) | `LabelsRepository`; the pattern for later repositories: injected client, `Result` with a label key on failure |

Allowed `{{params}}` for a key are exactly those in its default, so the default text is also the documentation. A registered key may not be a prefix of another (`a.b` and `a.b.c`), because dotted keys become nested objects for Transloco; a registry test enforces it.

### 5. Resolution
Override, then default, then the key itself; never empty, never throws. Interpolation is a single pass of one regular expression over the template, so values are inserted literally and never expanded again; a placeholder with no supplied value is left as written so the omission is visible. Text is never parsed as markup anywhere in these packages; apps must render it as text (Angular interpolation does).

The resolver is built from `(eventId, rows)` and drops rows whose `eventId` differs, so a mix-up between events cannot leak wording.

### 6. Transloco loader
A plain class with `getTranslation(lang): Promise<Translation>` and a `source` property (`network`, `cache` or `defaults`), structurally matching Transloco's `TranslocoLoader` with no Angular import, so the apps register it with a factory per event. Flow: fetch overrides; on success write them to the optional cache hook and use them; on failure read the cache hook; if that is empty use defaults alone. Any `lang` returns the English translation because no other language exists. Each event gets its own loader and Transloco scope, so wording never crosses events.

### 7. Offline and sync
Attendees only read. The cacheable unit is the complete override list of one event, read in one request and replaced wholesale on each successful pull, so a reset label disappears from the cache without tombstones or `updated_at` bookkeeping (a set is a few hundred rows at most). Staleness and the cache itself belong to `packages/offline`; this change provides the loader hook and the replace-on-pull contract. No outbox operations: organisers edit online in `apps/manage`. Revocation: after a membership is removed, pulls return nothing, and `packages/offline` clears the event's data on the membership signal as already specified.

### 8. Realtime and Storage
None. Overrides reach clients on the next pull; pushing changes is out of scope. No Storage buckets.

### 9. Testing
- pgTAP: every operation for every role, AAL1 and AAL2, other event, other organisation, anonymous, draft and archived visibility, constraints, triggers, cascades.
- Unit: registry self-checks, validation, resolver, interpolation, translation building, loader flows, repository with a fake client, drift between the migration and the domain rules.
- Integration (real stack): an AAL2 organiser saves and resets through the repository; an attendee loads the translation through the loader; denial cases with real sessions.

## Risks / Trade-offs

- [Organiser text shown to attendees could carry markup] → text-only rendering is a spec requirement, values are length-limited, and nothing here parses markup.
- [Reusing the events policy couples label reads to event visibility] → intended, and pinned by tests.
- [An unfiltered read of a large table scans per row] → reads are always by `event_id` through the unique index; the repository exposes only that query.
- [No locale column, so adding languages needs a migration] → accepted for now (decided); the registry and loader already take a `lang` argument.
- [Loader is only structurally compatible with Transloco] → verified when the first app registers it; the interface is two lines.
- [Unknown keys accepted by the database] → by design for version skew; validation lives in the repository and resolver.

## Migration Plan

New table, policies and triggers via migrations, no data to move. The auth keys keep their names and defaults, so nothing existing changes. Rollback before first deploy is squashing unmerged migrations; after deploy, a forward migration.

## Open Questions

- Whether service-admin event templates will later lock or hide some labels. It would add a column or table and a policy, not change these specs.
