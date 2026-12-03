# event-content Specification

## Purpose

Defines the rules shared by every kind of per-event content (FAQ groups, FAQ entries, venues and information pages): scoping to one event, who may write and read, publishing, ordering, provenance, field limits and the offline-ready complete set.

## Requirements

### Requirement: Content belongs to exactly one event
The system SHALL store every content row with an organisation and an event, referencing the event through a composite key that includes the organisation, and SHALL delete a row when its event is deleted. This applies to FAQ groups, FAQ entries, venues and information pages alike.

#### Scenario: Cross-organisation reference rejected
- **WHEN** a content row is written with an organisation that differs from its event's organisation
- **THEN** the database rejects the write with a foreign key violation

#### Scenario: Event deletion removes its content
- **WHEN** an event is deleted
- **THEN** all of its FAQ groups, entries, venues and information pages are deleted

### Requirement: Only organiser editors and owners write content
The system SHALL allow `organiser_editor` and `organiser_owner` of an event, with an AAL2 session, to create, change and delete that event's content, and SHALL deny every other role and session for all four content types.

#### Scenario: Editor creates and owner deletes
- **WHEN** an editor with AAL2 creates a venue and an owner with AAL2 deletes it
- **THEN** both operations succeed

#### Scenario: Viewer denied
- **WHEN** an `organiser_viewer` creates, changes or deletes any content row
- **THEN** the operation is denied

#### Scenario: Attendee, speaker and sponsor staff denied
- **WHEN** an attendee, a speaker or sponsor staff writes content for their event
- **THEN** the write is denied

#### Scenario: Organiser at AAL1 denied
- **WHEN** an editor with only an AAL1 session writes content
- **THEN** the write is denied

#### Scenario: Organiser of a sibling event denied
- **WHEN** an organiser of event A writes content for event B of the same organisation
- **THEN** the write is denied and no row changes

#### Scenario: Organiser of another organisation denied
- **WHEN** an organiser of organisation A writes content for an event of organisation B
- **THEN** the write is denied and no row changes

#### Scenario: Anonymous denied
- **WHEN** an unauthenticated request writes content
- **THEN** the write is denied

### Requirement: Attendees read only published content of events they can see
The system SHALL return a content row to an attendee or speaker only when the row is published and its event is published or live and they belong to it, SHALL return every row, including drafts, to the event's organisers with an AAL2 session, and SHALL return nothing to anyone else.

#### Scenario: Attendee reads published content
- **WHEN** an attendee of a live event selects published content
- **THEN** those rows are returned

#### Scenario: Draft rows hidden from attendees
- **WHEN** an attendee selects a row that has not been published
- **THEN** it is not returned, while the event's organisers still see it

#### Scenario: Draft and archived events hide everything from attendees
- **WHEN** the event is draft or archived
- **THEN** attendees receive no content rows, while organisers still do

#### Scenario: Organiser viewer reads drafts
- **WHEN** an `organiser_viewer` with AAL2 selects content
- **THEN** all rows including drafts are returned, and they still cannot write

#### Scenario: Another event, another organisation, non-member, anonymous
- **WHEN** an attendee of event A, a user of another organisation, a signed-in non-member or an unauthenticated request selects event B's content
- **THEN** no rows are returned

#### Scenario: Organiser at AAL1 reads nothing
- **WHEN** an organiser with only an AAL1 session selects content
- **THEN** no rows are returned

#### Scenario: Revoked membership takes effect at once
- **WHEN** an attendee's membership is removed
- **THEN** their next query returns no content for that event

### Requirement: Rows are unpublished until published
The system SHALL create every content row unpublished unless told otherwise, SHALL let editors and owners publish and unpublish rows, and SHALL stop returning an unpublished row to attendees at once.

#### Scenario: New rows start as drafts
- **WHEN** an editor creates a row without stating whether it is published
- **THEN** it is unpublished and attendees do not see it

#### Scenario: Publish and unpublish
- **WHEN** an editor publishes a row and later unpublishes it
- **THEN** attendees see it in between and not after

### Requirement: Rows have a deterministic order
The system SHALL give every orderable row a non-negative `sort_order`, SHALL return rows ordered by `sort_order`, then creation time, then id, and SHALL allow equal values.

#### Scenario: Reorder
- **WHEN** an editor gives rows new sort orders
- **THEN** readers receive them in the new order

#### Scenario: Ties are stable
- **WHEN** two rows share a sort order
- **THEN** they are returned in the same order every time

#### Scenario: Negative order rejected
- **WHEN** a row is saved with a negative sort order
- **THEN** the database rejects the write

### Requirement: Changes are attributed and rows cannot move between events
The system SHALL record the editing account and time on every write, SHALL ignore a client-supplied editor, SHALL NOT allow a row's event or organisation to change, and SHALL keep a row when its editing account is deleted.

#### Scenario: Editor recorded
- **WHEN** an editor saves a row and supplies someone else as the editor
- **THEN** the stored editor is the caller's own account

#### Scenario: Event cannot change
- **WHEN** an owner of two events moves a row from one event to the other
- **THEN** the update is rejected

#### Scenario: Account deletion keeps the content
- **WHEN** the editing account is deleted
- **THEN** the row remains and its editor is cleared

### Requirement: Text fields are required where needed and always bounded
The system SHALL reject blank values for required text fields and values longer than the field's limit, in the database as well as in clients.

#### Scenario: Blank required text
- **WHEN** a required title, name or question is empty or only whitespace
- **THEN** the database rejects the write

#### Scenario: Over-long text
- **WHEN** a text or Markdown field exceeds its limit
- **THEN** the database rejects the write

### Requirement: An event's published content is readable as one complete set
The system SHALL let an authorised client read all content rows of one event it may see, so an offline client can cache the set and replace it wholesale on the next pull, where a row missing from the new set means it was unpublished or deleted.

#### Scenario: Complete set
- **WHEN** an attendee reads the content of their live event
- **THEN** they receive every published row of every content type for that event

#### Scenario: Replacement drops removed rows
- **WHEN** an organiser unpublishes or deletes a row and a client replaces its cached set with a new pull
- **THEN** the cached set no longer contains that row

#### Scenario: Offline with a cached set
- **WHEN** the device is offline and a previously pulled set is cached
- **THEN** the client keeps showing that set until the next successful pull

#### Scenario: Revoked access empties the next pull
- **WHEN** a user's access to an event is removed and the client pulls again
- **THEN** the pull returns no rows

### Requirement: Page headings and empty states are labels
The system SHALL show every heading and empty-state text of the content pages through registered label keys with English defaults, so organisers can reword them per event, and SHALL NOT hard-code that text.

#### Scenario: Keys are registered
- **WHEN** the label registry is read
- **THEN** it contains keys for the FAQ, venues and information pages headings and empty states, each with a non-blank English default
