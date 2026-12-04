# manage/schedule-editing Specification

## Purpose

Defines the organiser screens that manage an event's sessions, speakers, tracks, rooms and session types, so organisers can build the schedule without a developer.

## Requirements

### Requirement: The in-event menu reaches the schedule screens
The manage app SHALL add Sessions, Speakers and Schedule lists (tracks, rooms, session types) to the open event's menu, each at its own address that works after a reload, using the label keys `manage.nav.sessions`, `manage.nav.speakers` and `manage.nav.lists`, and SHALL mark the open area.

#### Scenario: Open an area
- **WHEN** an organiser chooses Sessions
- **THEN** the sessions screen of that event opens and its menu entry is marked as current

#### Scenario: Deep link
- **WHEN** an organiser reloads the page on a session's edit address
- **THEN** the same session opens for editing

#### Scenario: Unknown or another event's session
- **WHEN** an organiser opens an edit address for a session that is not in this event
- **THEN** the screen shows the not-found text and nothing of another event

### Requirement: Sessions can be managed
An editor or owner SHALL be able to create, edit, publish, unpublish and delete sessions: title, Markdown abstract (with a character count and a preview that uses the attendee renderer), start and end entered in the event's time zone, and optional room, track, type and ordered speakers chosen from this event's lists. The list SHALL show every session, published or not, in time order with its day, and SHALL show the zone used.

#### Scenario: Create with times in event time
- **WHEN** an editor of a London event enters a start of 09:00 and an end of 10:00 on 2027-06-01
- **THEN** the session is stored as 08:00 to 09:00 UTC and listed as 09:00 to 10:00 with the zone named

#### Scenario: End before start
- **WHEN** an editor saves an end that is not after the start
- **THEN** the form shows the label key `content.error.bad_time`, sends no request and keeps the typed text

#### Scenario: Pick only this event's lists
- **WHEN** an editor opens the room, track, type and speaker pickers
- **THEN** they list only this event's rows

#### Scenario: Speakers in order
- **WHEN** an editor adds two speakers and moves the second above the first
- **THEN** the session is saved with the speakers in that order in one operation

#### Scenario: Delete asks first
- **WHEN** an editor chooses to delete a session
- **THEN** a confirmation appears, and only confirming deletes it

#### Scenario: Hostile text
- **WHEN** a title or abstract contains markup
- **THEN** lists and previews show it as text and nothing runs

### Requirement: Speakers can be managed
An editor or owner SHALL be able to create, edit, publish, unpublish and delete speakers (name, job title, company, Markdown biography with count and preview), and delete SHALL ask first and name how many sessions the speaker is in.

#### Scenario: Delete names the sessions
- **WHEN** an editor deletes a speaker who is in two sessions
- **THEN** the confirmation says two sessions are affected, and confirming removes the speaker and keeps the sessions

#### Scenario: Duplicate name
- **WHEN** an editor saves a speaker whose name already exists in the event
- **THEN** the form shows `content.error.duplicate` and keeps the typed text

### Requirement: Tracks, rooms and session types can be managed
An editor or owner SHALL be able to create, rename, reorder (up and down) and delete the three lists on one screen, a room MAY be set to one of the event's venues, and deleting SHALL name how many sessions use the row.

#### Scenario: Reorder
- **WHEN** an editor moves a track up
- **THEN** the list shows the new order after the screen re-reads it

#### Scenario: Delete a room in use
- **WHEN** an editor deletes a room that three sessions use and confirms
- **THEN** the room is removed and the three sessions have no room

### Requirement: Viewers and other roles are read-only
The manage app SHALL show organiser viewers every session, speaker and list row with no create, edit, publish, reorder or delete controls and the notice `shell.manage.read_only`, and SHALL refuse every write from them in the database. A person who is not an organiser of the event, or is an organiser at AAL1, SHALL reach no schedule data.

#### Scenario: Viewer
- **WHEN** an organiser viewer opens the sessions screen
- **THEN** all sessions are listed with their state and there are no controls

#### Scenario: Altered client
- **WHEN** a viewer's client sends a session update itself
- **THEN** the database changes nothing

#### Scenario: Another organisation
- **WHEN** an organiser of another organisation opens this event's schedule address
- **THEN** the screen shows the not-found state

### Requirement: Saving shows its result and never loses typing
Every save SHALL be checked against the same rules as the database before a request, SHALL send one request however often it is pressed, SHALL show a failure as a label key and keep the typed text, and SHALL re-read the data after success. Offline, the screens SHALL show `shell.offline.title` and send nothing.

#### Scenario: Double press
- **WHEN** an editor presses Save twice quickly
- **THEN** one request is sent

#### Scenario: Refused write
- **WHEN** the database refuses a save
- **THEN** the form shows the matching `content.error.*` key and keeps its text

#### Scenario: Offline
- **WHEN** the device is offline
- **THEN** the screens show `shell.offline.title` and no request is made
