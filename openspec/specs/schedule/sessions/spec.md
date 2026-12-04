# schedule/sessions Specification

## Purpose

Defines sessions: a titled slot with a start and end time and an optional room, track and type, which attendees can read once published.

## Requirements

### Requirement: Sessions have a title, a time range and optional links
The system SHALL store each session with a title of 1 to 160 characters, an optional Markdown abstract of at most 10000 characters, a start and an end instant (UTC), an optional room, track and session type of the same event, and SHALL start it unpublished. The end SHALL be after the start.

#### Scenario: Minimal session
- **WHEN** an editor creates a session with a title, start and end
- **THEN** it exists, unpublished, with no room, track, type, abstract or speakers

#### Scenario: End before start
- **WHEN** a session has an end equal to or before its start
- **THEN** the database rejects the write

#### Scenario: Limits
- **WHEN** a title is blank or over 160 characters, or an abstract is over 10000
- **THEN** the database rejects the write

#### Scenario: Link to another event's list
- **WHEN** a session is created or changed to use a room, track or type of another event
- **THEN** the database rejects the write

#### Scenario: Same title twice
- **WHEN** two sessions in one event share a title (a repeated workshop at different times)
- **THEN** both are accepted

### Requirement: Times are stored in UTC and shown in the event's zone
The system SHALL store session times as UTC instants and the apps SHALL enter and display them in the event's time zone with the zone named, so that a session keeps its meaning wherever the viewer is.

#### Scenario: Entered in event time
- **WHEN** an organiser of a London event enters 09:00 on a summer date
- **THEN** the stored instant is 08:00 UTC and the screens show 09:00 with the zone named

#### Scenario: Daylight saving
- **WHEN** a session is on the day the clocks change
- **THEN** its displayed time is the local time in the event's zone for that instant

### Requirement: Sessions are readable only when published, except to organisers
The system SHALL let a person who can read an event read a session only when it is published, and SHALL let organiser viewers, editors and owners at AAL2 read all of the event's sessions. Only editors and owners at AAL2 SHALL create, change, publish, unpublish and delete sessions.

#### Scenario: Attendee sees published only
- **WHEN** an attendee of a live event reads its sessions
- **THEN** published sessions are returned and drafts are not

#### Scenario: Unpublish takes effect at once
- **WHEN** an editor unpublishes a session
- **THEN** the next read by an attendee no longer returns it

#### Scenario: Viewer reads all, writes none
- **WHEN** an organiser viewer at AAL2 reads sessions and tries to update one
- **THEN** drafts are returned and the update changes zero rows

#### Scenario: Another event or organisation
- **WHEN** a person with no access to the event reads or writes its sessions
- **THEN** no rows are returned and a write is refused

#### Scenario: Write denied below editor
- **WHEN** an attendee, a speaker-role member, an organiser at AAL1, or an anonymous caller writes a session
- **THEN** the write is refused and nothing changes

### Requirement: Sessions follow the event's lifecycle
The system SHALL show sessions to non-organisers only while the event is readable to them, and SHALL delete an event's sessions with the event.

#### Scenario: Draft event
- **WHEN** an attendee reads the sessions of an event that is still a draft
- **THEN** no rows are returned

#### Scenario: Event deleted
- **WHEN** an event is deleted
- **THEN** its sessions and speaker links are deleted too

### Requirement: Writes record who made them and cannot move a row
The system SHALL record the signed-in writer on each change and SHALL refuse to move a session, speaker or list row to another event or organisation.

#### Scenario: Writer recorded
- **WHEN** an editor creates a session
- **THEN** the row records that editor, whatever the client supplied

#### Scenario: Move refused
- **WHEN** an update tries to change a session's event
- **THEN** the database rejects it
