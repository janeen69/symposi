# Proposal

## Why

Project rules ban hard-coded attendee-facing text: every heading, help text and empty state needs a key with an English default that organisers can reword per event. Only the auth messages have keys so far, and nothing stores or applies overrides. Every later feature (agenda, speakers, sponsors) needs this first.

## What Changes

Delivers one capability: **every attendee-facing string is a registered key with an English default, and organisers can override its wording per event.**

- A typed label registry in `packages/domain`: key, English default, with allowed `{{params}}` taken from the default. The existing auth keys move in unchanged.
- New table `event_labels` (per-event overrides, unique per event and key) with RLS: organisers (editor and owner, AAL2) write, event members read, everyone else denied.
- A framework-agnostic resolver in new `packages/labels`: override, then default, then the key itself, with `{{param}}` interpolation, rendered as plain text.
- A Transloco loader in `packages/labels`, bound to one event, producing the translation object. It is a plain class with no Angular dependency, so apps only register it.
- `packages/data-access`, created here with its first repository, `LabelsRepository` (list, save, reset), validating against the registry before writing.
- Conventions: key format `namespace.group.name`, validation rules for override values.

## Capabilities

### New Capabilities
- `content/event-labels`: per-event label overrides: storage, who can read and write, reset to default, isolation between events and organisations, offline-ready shape.
- `content/label-resolution`: the registry, key conventions, override validation, resolution order, interpolation and the Transloco loader.

### Modified Capabilities
<!-- None: existing specs refer to label keys by name and are unchanged. -->

## Impact

- **Packages**: `packages/domain` (registry, validation), `packages/db` (table and migration), new `packages/labels`, new `packages/data-access`; `packages/auth` unchanged.
- **Apps**: neither app exists. `apps/manage` will edit labels and `apps/attendee` will load them through the loader.
- **Supabase**: one migration, pgTAP tests. No Edge Functions, Storage or Realtime.
- **Private platform repo**: nothing required. It may later seed overrides for an event through a privileged connection.

## Security and privacy

- Overrides are organiser-written text shown to attendees. They are rendered as text only, never as HTML, and are length-limited.
- Policies are tested for other event, other organisation, each role, anonymous and AAL1 organiser; attendees cannot read overrides of draft or archived events.
- No personal data is stored. `updated_by` references the editing account and is cleared if the account is deleted.

## Open decisions and assumptions

- **Languages**: English only; the table has no locale column, so adding languages later is a migration.
- **Locked labels**: assumed every registered key is organiser-editable. Service-admin event templates that lock or hide fields are not part of this change.
- **Unknown keys**: the database accepts any well-formed key so older and newer app versions coexist; the repository rejects keys not in the registry and the resolver ignores them.

## Non-goals

- Editor screen in `apps/manage` and any Angular wiring.
- Offline caching and sync (`packages/offline`); this change only fixes the shape to cache: the full override list of one event, replaced wholesale.
- Translations, locale fallback, rich text or markdown.
- Import and export of labels, copying an event, realtime push of changes.
