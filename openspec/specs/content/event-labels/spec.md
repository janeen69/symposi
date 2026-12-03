# event-labels Specification

## Purpose

Defines per-event label overrides: how an organiser's replacement wording for a label is stored, who may write and read it, and how it behaves for offline clients and when events, accounts or memberships change.

## Requirements

### Requirement: One override per event and key
The system SHALL store at most one override per event and label key, holding the replacement text. Keys SHALL be well-formed (`namespace.group.name`, lower case, at most 100 characters) and values SHALL be non-blank and at most 2000 characters. Overrides SHALL NOT carry a locale.

#### Scenario: Save an override
- **WHEN** an organiser editor saves wording for a key in their event
- **THEN** one override row exists for that event and key

#### Scenario: Saving again replaces
- **WHEN** the same key is saved again for the same event
- **THEN** the existing row is updated and no second row exists

#### Scenario: Malformed key rejected
- **WHEN** a key such as `Home Title` or `home` is saved
- **THEN** the database rejects the write

#### Scenario: Blank or oversized value rejected
- **WHEN** a value that is empty, only whitespace, or longer than 2000 characters is saved
- **THEN** the database rejects the write

#### Scenario: Cannot reference another organisation's event
- **WHEN** a row is written with an organisation that differs from its event's organisation
- **THEN** the database rejects the write with a foreign key violation

### Requirement: Only organiser editors and owners write overrides
The system SHALL allow `organiser_editor` and `organiser_owner` of an event, with an AAL2 session, to create, change and delete that event's overrides, and SHALL deny every other role and session, including organisers of other events or organisations.

#### Scenario: Editor saves and owner resets
- **WHEN** an editor with AAL2 saves an override and an owner with AAL2 deletes it
- **THEN** both operations succeed

#### Scenario: Viewer denied
- **WHEN** an `organiser_viewer` writes an override
- **THEN** the write is denied

#### Scenario: Attendee, speaker and sponsor staff denied
- **WHEN** an attendee, a speaker or sponsor staff writes an override for their event
- **THEN** the write is denied

#### Scenario: Organiser at AAL1 denied
- **WHEN** an editor with only an AAL1 session writes an override
- **THEN** the write is denied

#### Scenario: Organiser of a sibling event denied
- **WHEN** an organiser of event A writes an override for event B of the same organisation
- **THEN** the write is denied and no row changes

#### Scenario: Organiser of another organisation denied
- **WHEN** an organiser of organisation A writes an override for an event of organisation B
- **THEN** the write is denied and no row changes

#### Scenario: Anonymous denied
- **WHEN** an unauthenticated request writes an override
- **THEN** the write is denied

### Requirement: Members read overrides of events they can see
The system SHALL return an event's overrides to its attendees and speakers while the event is published or live, and to its organisers (AAL2) at any status, and SHALL return nothing to anyone else.

#### Scenario: Attendee reads a live event's overrides
- **WHEN** an attendee of a live event selects its overrides
- **THEN** all of that event's overrides are returned

#### Scenario: Draft and archived events are hidden from attendees
- **WHEN** an attendee selects overrides of an event that is draft or archived
- **THEN** no rows are returned, while the event's organisers still see them

#### Scenario: Another event of the same organisation
- **WHEN** an attendee of event A selects overrides of event B they do not belong to
- **THEN** no rows are returned

#### Scenario: Another organisation
- **WHEN** a user of organisation A selects overrides of an event of organisation B
- **THEN** no rows are returned

#### Scenario: Non-member and anonymous
- **WHEN** a signed-in user with no membership, or an unauthenticated request, selects overrides
- **THEN** no rows are returned

#### Scenario: Revoked membership takes effect at once
- **WHEN** an attendee's membership is removed
- **THEN** their next query returns no overrides for that event

### Requirement: Deleting an override restores the default
The system SHALL treat a label with no override row as using its English default, so removing the row is how an organiser resets wording.

#### Scenario: Reset
- **WHEN** an organiser deletes an override
- **THEN** no row exists for that key and readers resolve the default again

### Requirement: Overrides belong to their event and record who changed them
The system SHALL delete an event's overrides with the event, SHALL record the editing account and time on every write, SHALL ignore any client-supplied editor, and SHALL NOT allow a row's key, event or organisation to change.

#### Scenario: Editor is recorded
- **WHEN** an editor saves an override and tries to set `updated_by` to someone else
- **THEN** the stored `updated_by` is the editor's own account

#### Scenario: Key cannot be changed
- **WHEN** an editor updates the key of an existing override
- **THEN** the update is rejected

#### Scenario: Event cannot be changed
- **WHEN** an owner of two events moves an override from one to the other
- **THEN** the update is rejected

#### Scenario: Account deletion keeps the wording
- **WHEN** the editing account is deleted
- **THEN** the override remains and its `updated_by` is cleared

#### Scenario: Event deletion removes overrides
- **WHEN** an event is deleted
- **THEN** its overrides are deleted

### Requirement: An event's overrides are readable as one complete set
The system SHALL let a client read all current overrides of one event in a single request, so an offline client can cache the set and replace it wholesale on the next pull. A pulled set that no longer contains a key means that key is back to its default.

#### Scenario: Complete set
- **WHEN** an authorised client selects overrides for an event
- **THEN** it receives every current override of that event in one response

#### Scenario: Replacement removes reset labels
- **WHEN** an organiser resets a label and a client replaces its cached set with a new pull
- **THEN** the cached set no longer contains that key

#### Scenario: Offline with a cached set
- **WHEN** the device is offline and a previously pulled set is cached
- **THEN** the client keeps resolving wording from that set until the next successful pull

#### Scenario: Revoked access empties the cache on the next pull
- **WHEN** a user's access to an event is removed and the client replaces its cached set with a new pull
- **THEN** the pull returns no overrides, so the replaced set is empty (the client learns the access was revoked from the membership query, not from an empty result)
