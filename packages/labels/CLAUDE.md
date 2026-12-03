# packages/labels

Resolves attendee-facing text for ONE event: the English default from the registry, replaced by
that event's override when an organiser has reworded it. Framework-agnostic (no Angular). Specs:
`openspec/specs/content/` (`event-labels`, `label-resolution`). Nothing here decides access: the
database does, through RLS on `event_labels`.

## The rule

No hard-coded attendee-facing text anywhere: headings, intros, help text, button labels, empty
states, errors. Every string is a registered key with an English default, and organisers can reword
it per event.

## Adding a label

1. Add the key and its English default to a namespace map in `packages/domain/src/labels/`
   (for example `agenda.ts`), and spread that map into `LABEL_DEFAULTS` in `registry.ts`.
2. Key format: `namespace.group.name`, lower case with underscores (`agenda.empty_state.title`).
   A key may not be a prefix of another (`a.b` and `a.b.c`), because keys become nested objects.
3. Parameters: write `{{name}}` in the default. An organiser's override may use only the
   parameters the default has (it may drop them). The default text is the documentation.
4. Run `npm run test:unit`: the registry self-check fails on a malformed key, a prefix clash or a
   blank default, and the migration drift test fails if the key rules no longer match the database.
5. No database change is needed: the database stores only overrides, so a new key works at once.

Changing an existing default changes it for every event that has not overridden it; renaming a key
orphans existing overrides (they are ignored, never an error), so prefer adding a new key.

## Using it

```ts
import { createEventLabelResolver, createEventLabelsLoader } from '@symposi/labels';
import { LabelsRepository } from '@symposi/data-access';

// Plain lookups (one resolver per event):
const labels = createEventLabelResolver(eventId, rows);       // rows from LabelsRepository.listOverrides
labels.t('agenda.empty_state.title');
labels.t('home.greeting', { name: attendee.firstName });

// Transloco: register a loader per event. It is a plain class with no Angular import.
const loader = createEventLabelsLoader({
  eventId,
  fetchOverrides: async () => { const r = await repo.listOverrides(eventId); if (!r.ok) throw new Error(r.labelKey); return r.value; },
  cache,                         // packages/offline's cache, optional
});
// provide it with a factory per event scope; check loader.source ('network' | 'cache' | 'defaults')
```

## Behaviour to rely on

- **Order:** override, then default, then the key itself. Never blank, never throws.
- **Plain text only.** Nothing here parses markup. Render the result as TEXT (Angular `{{ }}`
  interpolation does); never bind it with `[innerHTML]`. Organisers can type `<script>`; it must stay inert.
- **Parameters** are replaced in a single pass, so a value containing `{{x}}` is not expanded again.
  A placeholder with no value stays visible (`{{name}}`) so a missing parameter is noticed, not blank.
- **Events never mix.** A resolver or loader is bound to one event; rows of another event are ignored.
  An attendee of several events needs one loader (and Transloco scope) per event.
- **Bad data is ignored, not fatal:** rows for unknown keys (a newer app version), and values that
  no longer validate, are skipped and the default shows.
- **Only English exists.** Any `lang` returns English.

## Offline contract (for `packages/offline`)

The cacheable unit is the COMPLETE override list of one event (a few hundred rows at most), read in
one request and replaced wholesale on every successful pull. There are no tombstones: a key missing
from the new set is back to its default. Implement `LabelsCache` (`read`, `write`) and pass it to the
loader. When a membership is removed, pulls return nothing and the offline layer clears the event's
data from the membership signal, not from an empty label result (an empty result also means "no
overrides").

## Editing overrides (for apps/manage)

Use `LabelsRepository` (`packages/data-access`): `saveOverride` validates against the registry before
sending and needs an organiser editor or owner with an AAL2 session; `resetOverride` deletes the row.
Both return `{ ok: false, labelKey }` on failure. Show `labels.error.*` text through the resolver.

## Tests

`npm run test:unit` covers the resolver, interpolation, translation and loader. `npm run db:test` covers
the table and RLS. `npm run test:integration` runs the repository and loader against the real stack.
