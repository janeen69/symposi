# manage/label-editing Specification

## Purpose

Defines how organisers see every attendee-facing label of an event with its default, change the wording for that event only, and reset it to the default.

## Requirements

### Requirement: Every attendee-facing label is listed with its default and override
The Wording screen SHALL list each attendee-facing label key of the registry with its English default and, where the event overrides it, the current override, and SHALL let the organiser filter to changed labels only. Keys that belong to the organiser screens themselves MUST NOT be listed.

#### Scenario: Full list
- **WHEN** an organiser opens Wording for an event with two overrides
- **THEN** all attendee-facing keys are listed with their defaults, and the two overridden ones show their override

#### Scenario: Changed only
- **WHEN** the organiser filters to changed labels
- **THEN** only the two overridden keys remain

#### Scenario: Organiser keys hidden
- **WHEN** the list is shown
- **THEN** no key of the organiser screens (for example `manage.*` or `shell.manage.*`) appears

### Requirement: An override can be saved and reset
Editors and owners SHALL be able to save an override for a key, and to reset it, which removes the override so the default applies again. The new wording SHALL be validated against the registry (non-blank, at most 2000 characters, no control characters, placeholders only those in the default) before any request.

#### Scenario: Save
- **WHEN** an editor saves new wording for `faq.title`
- **THEN** the list shows it as overridden and the attendee app shows it after its next label refresh

#### Scenario: Reset
- **WHEN** an owner resets an override
- **THEN** the row is deleted and the list shows the default again

#### Scenario: Placeholder rules
- **WHEN** an override for `home.intro` drops `{{event}}`
- **THEN** it is accepted; when it adds `{{other}}` the form shows the label key `labels.error.bad_placeholder` and no request is made

#### Scenario: Blank or over-long wording
- **WHEN** the wording is blank or longer than 2000 characters
- **THEN** the form shows `labels.error.empty` or `labels.error.too_long`

#### Scenario: Placeholders are shown
- **WHEN** a key's default uses placeholders
- **THEN** the editor names the placeholders that may be used

### Requirement: Label editing is limited to editors and owners
Viewers SHALL see the list and overrides read-only, and any other role or session SHALL be refused by the database.

#### Scenario: Viewer
- **WHEN** an `organiser_viewer` opens Wording
- **THEN** the list is shown with no edit or reset controls

#### Scenario: Altered client
- **WHEN** a viewer's client sends an override write
- **THEN** the database refuses it and the app shows the label key `labels.error.not_allowed`

#### Scenario: Another event
- **WHEN** an organiser of event A tries to save an override for event B
- **THEN** it is refused and event B's overrides are unchanged
