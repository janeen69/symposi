# schedule/speakers Specification

## Purpose

Defines speakers as per-event records that organisers type in, and their ordered link to sessions, so attendees can see who is speaking without every speaker needing an account.

## Requirements

### Requirement: Speakers are per-event records with limited text fields
The system SHALL store each speaker with a name of 1 to 120 characters, an optional job title of at most 120 characters, an optional company of at most 120 characters and an optional Markdown biography of at most 5000 characters, SHALL start unpublished, and SHALL reject a second speaker in the same event whose name differs only by letter case or surrounding whitespace. Name, job title and company are plain text.

#### Scenario: Name only
- **WHEN** an editor creates a speaker with just a name
- **THEN** it exists, unpublished, with no title, company or biography

#### Scenario: Duplicate name rejected
- **WHEN** a speaker named "ada lovelace " is created where "Ada Lovelace" exists in the event
- **THEN** the database rejects the write with a uniqueness violation

#### Scenario: Limits
- **WHEN** a name is blank or over 120 characters, or a biography is over 5000
- **THEN** the database rejects the write

#### Scenario: Markup stays literal
- **WHEN** a company is `<i>Acme</i>`
- **THEN** it is stored and returned unchanged, for the app to show as text

### Requirement: Speakers are linked to sessions in order
The system SHALL link a session to zero or more speakers of the same event with an order, SHALL allow a speaker once per session, and SHALL let an editor replace a session's whole speaker list in one atomic operation.

#### Scenario: Ordered link
- **WHEN** an editor sets a session's speakers to B then A
- **THEN** the session lists B first, then A

#### Scenario: Atomic replace
- **WHEN** a replacement names a speaker of another event
- **THEN** the operation fails and the session keeps its previous speakers

#### Scenario: Speaker in another event
- **WHEN** a link is created between a session and a speaker of a different event
- **THEN** the database rejects it

#### Scenario: Deleting a speaker
- **WHEN** an editor deletes a speaker linked to sessions
- **THEN** the speaker and its links are removed and the sessions remain

### Requirement: Attendees see only published speakers of visible sessions
The system SHALL let a person who can read an event read a speaker only when the speaker is published, and a link only when both its session and its speaker are readable by that person. Organiser viewers, editors and owners at AAL2 read everything. Only editors and owners at AAL2 write.

#### Scenario: Unpublished speaker hidden
- **WHEN** an attendee reads a published session that is linked to an unpublished speaker
- **THEN** the session is returned and the speaker and the link are not

#### Scenario: Viewer reads all
- **WHEN** an organiser viewer at AAL2 reads speakers
- **THEN** published and unpublished speakers are returned

#### Scenario: Another event or organisation
- **WHEN** a person with no access to the event reads or writes its speakers or links
- **THEN** no rows are returned and a write is refused

#### Scenario: Write denied below editor
- **WHEN** an attendee, a speaker-role member, an organiser viewer, an organiser at AAL1, or an anonymous caller writes a speaker or link
- **THEN** the write is refused and nothing changes

### Requirement: A speaker role grants no editing
The system SHALL give a member with the speaker role the same read access as an attendee and no write access to sessions or speakers.

#### Scenario: Speaker edits a session
- **WHEN** a member with the speaker role updates a session they present
- **THEN** zero rows change
