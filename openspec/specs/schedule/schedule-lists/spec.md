# schedule/schedule-lists Specification

## Purpose

Defines the organiser-managed lists a session can point at: tracks, rooms and session types. They are per-event lists, never fixed in code, and are visible with the event.

## Requirements

### Requirement: Tracks, rooms and session types are per-event lists
The system SHALL store tracks, rooms and session types as separate per-event lists, each row with a name of 1 to 80 characters and an order, and SHALL reject a second row in the same list and event whose name differs only by letter case or surrounding whitespace. A room MAY name the venue it is in, which SHALL belong to the same event.

#### Scenario: Create in each list
- **WHEN** an editor creates a track "Engineering", a room "Hall A" and a session type "Workshop"
- **THEN** each exists in that event, in the order created

#### Scenario: Duplicate name rejected
- **WHEN** a track named "engineering " is created in an event that already has "Engineering"
- **THEN** the database rejects the write with a uniqueness violation

#### Scenario: Same name in another list or event
- **WHEN** a room is named "Engineering", or another event creates a track "Engineering"
- **THEN** it succeeds

#### Scenario: Limits
- **WHEN** a name is blank or over 80 characters, or the order is negative
- **THEN** the database rejects the write

#### Scenario: Room in another event's venue
- **WHEN** a room is created or changed to point at a venue of another event
- **THEN** the database rejects the write

### Requirement: Names are plain text
The system SHALL store list names exactly as typed and SHALL treat them as plain text everywhere.

#### Scenario: Markup stays literal
- **WHEN** a track name contains `<b>Dev</b>`
- **THEN** it is returned unchanged, for the app to show as text

### Requirement: List rows follow the event's visibility
The system SHALL let any person who can read an event read its tracks, rooms and session types (published or not as a row has no publish state), and SHALL let only organiser editors and owners at AAL2 create, change, reorder and delete them.

#### Scenario: Attendee reads the lists
- **WHEN** an attendee of a live event reads its tracks, rooms and types
- **THEN** all of them are returned in order

#### Scenario: Another event or organisation
- **WHEN** a person with no access to an event reads or writes its lists
- **THEN** no rows are returned and a write is refused

#### Scenario: Write denied below editor
- **WHEN** an attendee, speaker, organiser viewer, an organiser at AAL1, or an anonymous caller writes to a list
- **THEN** the write is refused and nothing changes

### Requirement: Deleting a list row never blocks and never removes sessions
The system SHALL let an editor delete a track, room or session type that sessions use, SHALL keep those sessions, and SHALL clear only the removed link.

#### Scenario: Delete a track in use
- **WHEN** an editor deletes a track used by three sessions
- **THEN** the three sessions remain, each with no track

#### Scenario: Lists leave with the event
- **WHEN** an event is deleted
- **THEN** its lists are deleted with it
