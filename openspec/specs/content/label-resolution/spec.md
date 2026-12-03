# label-resolution Specification

## Purpose

Defines the label registry, key conventions and override validation, and how a label's text is resolved for an event, including interpolation, plain-text handling and the loader that hands the result to Transloco.

## Requirements

### Requirement: Every attendee-facing string is a registered label
The system SHALL define each attendee-facing string as a registered key with an English default, and SHALL NOT hard-code such text elsewhere. Keys SHALL be unique, have the form `namespace.group.name` in lower case with underscores, and not be a prefix of another key. Defaults SHALL be non-blank.

#### Scenario: Existing auth keys are preserved
- **WHEN** the registry is read
- **THEN** every existing `auth.*` key is present with its existing English default

#### Scenario: Malformed key rejected at definition
- **WHEN** a label is registered with a key that does not match the format
- **THEN** the registry check fails

#### Scenario: A key cannot be a prefix of another
- **WHEN** both `home.title` and `home.title.short` are registered
- **THEN** the registry check fails, because dotted keys become nested objects and one name cannot be both text and a group

#### Scenario: Blank default rejected
- **WHEN** a label is registered with a blank default
- **THEN** the registry check fails

#### Scenario: Specs refer only to registered keys
- **WHEN** a spec mentions a label key
- **THEN** that key exists in the registry

### Requirement: Override values are validated before saving
The system SHALL accept an override only for a registered key, with a non-blank value of at most 2000 characters, free of control characters, using only the `{{params}}` that appear in the key's default. An override MAY omit parameters.

#### Scenario: Valid override
- **WHEN** a value for a registered key uses only its default's parameters
- **THEN** validation passes

#### Scenario: Parameter not in the default
- **WHEN** a value contains `{{unknown}}` that the default does not contain
- **THEN** validation fails with the reason `bad_placeholder`

#### Scenario: Parameter may be dropped
- **WHEN** a value omits a parameter that the default contains
- **THEN** validation passes

#### Scenario: Unknown key
- **WHEN** a value is validated for a key that is not registered
- **THEN** validation fails with the reason `unknown_key`

#### Scenario: Blank, oversized or control characters
- **WHEN** a value is blank, longer than 2000 characters or contains control characters
- **THEN** validation fails with a reason naming which rule was broken

### Requirement: Resolution order is override, default, key
The system SHALL resolve a label to the event's override when one exists, otherwise to the registry default, and otherwise to the key itself. Resolution SHALL always return non-empty text and SHALL NOT throw.

#### Scenario: Override wins
- **WHEN** an event has an override for a key
- **THEN** that wording is returned

#### Scenario: Default when no override
- **WHEN** an event has no override for a key
- **THEN** the English default is returned

#### Scenario: Unknown key
- **WHEN** a key that is neither registered nor overridden is resolved
- **THEN** the key itself is returned

#### Scenario: Override for an unregistered key is ignored
- **WHEN** an event's stored overrides contain a key the app's registry does not know
- **THEN** that override is ignored and nothing fails

### Requirement: Interpolation and plain text
The system SHALL replace `{{param}}` with the supplied value as text, SHALL leave a placeholder with no supplied value unchanged, and SHALL treat all label text as plain text, never parsing it as markup.

#### Scenario: Parameter replaced
- **WHEN** a label containing `{{name}}` is resolved with `name` supplied
- **THEN** the value appears in its place

#### Scenario: Missing parameter visible
- **WHEN** a label containing `{{name}}` is resolved with no `name`
- **THEN** the text still contains `{{name}}` rather than a blank

#### Scenario: Markup is not interpreted
- **WHEN** an override contains `<b>bold</b>` or `<script>`
- **THEN** the resolved text contains those characters literally and the loader output remains a plain string

#### Scenario: Parameter values are not re-expanded
- **WHEN** a supplied value itself contains `{{other}}`
- **THEN** it is inserted literally and not expanded again

### Requirement: Labels never mix between events
The system SHALL bind each resolver and loader to exactly one event, so an attendee who belongs to several events sees each event's wording only in that event.

#### Scenario: Two events, same key
- **WHEN** two events override the same key with different wording and each has its own resolver
- **THEN** each resolver returns only its own event's wording

#### Scenario: Another event's override never applies
- **WHEN** a resolver for event A is given overrides that belong to event B
- **THEN** it ignores them

### Requirement: The Transloco loader supplies defaults plus the event's overrides
The system SHALL provide a loader, bound to one event, that returns a translation object made of every registry default with that event's valid overrides applied, and SHALL fall back to defaults alone when overrides cannot be fetched, so an app is never left without text.

#### Scenario: Defaults with overrides applied
- **WHEN** the loader is asked for the English translation of an event with two overrides
- **THEN** the object contains every registered key, with those two keys showing the overrides

#### Scenario: Fetch fails
- **WHEN** the loader cannot fetch overrides, for example offline with nothing cached
- **THEN** it returns the defaults and reports that it fell back

#### Scenario: Cached overrides used when offline
- **WHEN** the loader is given a previously cached set because the fetch failed
- **THEN** the object applies the cached overrides

#### Scenario: Unknown language
- **WHEN** a language other than English is requested
- **THEN** the loader returns the English translation, since no other language exists yet

#### Scenario: Nested keys
- **WHEN** the object is read by a dotted key such as `auth.error.generic`
- **THEN** the corresponding text is found
