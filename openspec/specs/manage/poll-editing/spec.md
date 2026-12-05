# manage/poll-editing Specification

## Purpose

Defines how organisers create, publish, end, reopen, archive and review polls in the manage app: the editor, the settings that decide how voting and results behave, and the totals view.

## Requirements

### Requirement: The in-event menu reaches a Polls editor
The manage app SHALL show a Polls entry in the in-event menu for every organiser role, listing the event's polls with status, start and end, and SHALL read through the repositories with no local cache.

#### Scenario: Open
- **WHEN** an organiser of the event opens Polls
- **THEN** every poll of the event is listed in every state, with a filter by state

#### Scenario: Not an organiser
- **WHEN** a person who is not an organiser of the event opens the route
- **THEN** they are sent away and no poll is requested

### Requirement: Editors create and edit a poll
The editor SHALL let owners and editors set the question, the ordered answers (add, remove, move up and down until the poll is first published), an optional linked session, an optional start and end time typed in the event's zone, whether votes can be changed, and the results rule, and SHALL show viewers the same read-only.

#### Scenario: Create
- **WHEN** an editor saves a question with two answers
- **THEN** the draft poll is stored with the answers in the shown order

#### Scenario: Validation
- **WHEN** an editor saves a blank question or answer, an end not after the start, or more answers than the limit
- **THEN** nothing is saved and a label key explains why

#### Scenario: Answers locked
- **WHEN** an editor opens a poll that has been published
- **THEN** answers cannot be added, removed or moved, their wording can be corrected, and the other settings can be edited

#### Scenario: Viewer
- **WHEN** a viewer opens a poll
- **THEN** every control is read-only and a direct write is refused by the database

### Requirement: Editors set a poll's state and can delete it
The editor SHALL let owners and editors move a poll between draft, published, ended and archived in any direction, SHALL name what each move does to attendees, and SHALL let them delete a poll after a confirmation that says its votes are deleted too.

#### Scenario: Publish
- **WHEN** an editor publishes a draft with no start time
- **THEN** the poll opens at once and the screen shows that it opens now

#### Scenario: End
- **WHEN** an editor ends a published poll
- **THEN** it no longer accepts votes and its results follow the rule for a closed poll

#### Scenario: Reopen
- **WHEN** an editor reopens an ended poll
- **THEN** it is published again with its earlier votes

#### Scenario: Reopen after the end time
- **WHEN** an editor reopens a poll whose end time has passed
- **THEN** the editor is asked for a new end time or to clear it, and both are saved together

#### Scenario: Archive
- **WHEN** an editor archives a poll
- **THEN** attendees no longer see it, the organiser list shows it under the archived filter, and its totals can still be read

#### Scenario: Votes kept
- **WHEN** an editor moves a poll that has votes to draft or archived
- **THEN** the screen says the votes are kept and hidden, and they return if the poll is published again

#### Scenario: Delete
- **WHEN** an editor confirms deleting a poll
- **THEN** the poll, its answers and its votes are gone

### Requirement: Organisers see totals, never individual votes
The poll screen SHALL show every organiser role the number of votes per answer and in all, whatever the results rule, and SHALL NOT show who voted for what.

#### Scenario: Totals
- **WHEN** an organiser opens a poll with votes and a rule of never
- **THEN** the screen shows the totals, labelled as organiser-only

#### Scenario: No names
- **WHEN** an organiser looks for who voted
- **THEN** no per-person vote is shown or requested

### Requirement: Other roles and events are denied
The manage app SHALL show polls only to organisers of the open event.

#### Scenario: Attendee
- **WHEN** an attendee requests the event's drafts or totals through the manage routes
- **THEN** they receive none

#### Scenario: Another organisation
- **WHEN** an organiser of another organisation requests this event's polls
- **THEN** they receive none
