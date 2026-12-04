# schedule/bookmarks Specification

## Purpose

Defines a person's private bookmarks of sessions: what is stored, who may read and change it, and how it is kept consistent with the event's sessions.

## Requirements

### Requirement: A bookmark joins one person to one session of one event
The system SHALL store at most one bookmark per person and session, carrying the organisation and event of that session, and SHALL refuse a bookmark whose session belongs to another event.

#### Scenario: Add a bookmark
- **WHEN** an attendee bookmarks a published session of an event they can see
- **THEN** one bookmark exists for that person and session

#### Scenario: Adding twice is harmless
- **WHEN** the same person bookmarks the same session twice
- **THEN** there is still one bookmark and neither request fails

#### Scenario: Session of another event
- **WHEN** a bookmark names a session of a different event than the one it carries
- **THEN** the database refuses it

### Requirement: Only the owner reads and changes a bookmark
The system SHALL let a person read, add and remove only their own bookmarks, and SHALL let nobody else read them, including organisers of the event and attendees of the same event.

#### Scenario: Another attendee
- **WHEN** an attendee of the same event lists bookmarks
- **THEN** they see none of another person's bookmarks

#### Scenario: Organisers
- **WHEN** an organiser owner, editor or viewer at AAL2 lists bookmarks of their event
- **THEN** they see only bookmarks they made themselves

#### Scenario: Another event or organisation
- **WHEN** a person from another event or organisation reads or writes bookmarks of this event
- **THEN** they read nothing and every write is refused

#### Scenario: Anonymous
- **WHEN** a caller without a session reads or writes bookmarks
- **THEN** it is refused

#### Scenario: Cannot act for someone else
- **WHEN** a person adds or removes a bookmark naming another person
- **THEN** the change is refused or affects nothing

### Requirement: Only visible sessions can be bookmarked
The system SHALL accept a new bookmark only for a session the caller can currently read, so a draft or unknown session cannot be bookmarked.

#### Scenario: Draft session
- **WHEN** an attendee adds a bookmark for an unpublished session
- **THEN** it is refused

### Requirement: Removing a bookmark is idempotent
The system SHALL let a person remove their bookmark of a session and SHALL treat removing one that does not exist as success.

#### Scenario: Remove
- **WHEN** an attendee removes a bookmark
- **THEN** it no longer exists

#### Scenario: Remove twice
- **WHEN** the same removal is sent twice
- **THEN** both succeed

### Requirement: Bookmarks follow their session and their owner
The system SHALL delete a bookmark when its session or event is deleted or its owner's account is deleted, and SHALL keep it, without showing the session, while the session is unpublished.

#### Scenario: Session deleted
- **WHEN** an organiser deletes a session
- **THEN** the bookmarks of that session are deleted

#### Scenario: Account deleted
- **WHEN** a person's account is deleted
- **THEN** all their bookmarks are deleted

#### Scenario: Unpublished then published again
- **WHEN** a bookmarked session is unpublished and later published again
- **THEN** the person's bookmark is still there

### Requirement: Bookmark errors are reported by label key
The `BookmarksRepository` SHALL return results whose failures carry a label key, never raw database text, and SHALL not send a request that cannot succeed.

#### Scenario: Refused write
- **WHEN** the database refuses a write
- **THEN** the repository returns a failure with a label key
