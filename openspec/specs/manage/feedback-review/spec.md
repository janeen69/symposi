# manage/feedback-review Specification

## Purpose

Defines how organisers see the feedback their event received, who wrote it, how long feedback stays open, and how they get a session's feedback code to hand to its speaker.

## Requirements

### Requirement: The in-event menu reaches the Feedback screen
The manage app SHALL show a Feedback entry in the in-event menu for every organiser role, and the screen SHALL read through the repositories with no local cache.

#### Scenario: Open
- **WHEN** an organiser of the event opens the Feedback entry
- **THEN** the Feedback screen shows the sessions of the event

#### Scenario: Not an organiser
- **WHEN** a person who is not an organiser of the event opens the route
- **THEN** they are sent away and no feedback is requested

### Requirement: The screen summarises feedback per session
The Feedback screen SHALL list the event's sessions with the number of feedback rows and the average rating of each, and SHALL show an empty state, by label key, for a session with none.

#### Scenario: Summary
- **WHEN** a session has three feedback rows rated 3, 4 and 5
- **THEN** the screen shows a count of 3 and an average of 4

#### Scenario: None yet
- **WHEN** a session has no feedback
- **THEN** it shows the empty state `feedback.manage.none`

### Requirement: Organisers see who wrote each entry
Opening a session on the Feedback screen SHALL list its entries with the author's name, rating, comment, `submitted_at` and `created_at`, and SHALL render the comment as text, never as markup.

#### Scenario: Entry with author
- **WHEN** an organiser opens a session with feedback
- **THEN** each entry shows who wrote it, the rating, the comment and both timestamps in the event's zone

#### Scenario: Author without a readable name
- **WHEN** an author has no display name the organiser can read
- **THEN** the entry shows the label key `feedback.manage.unnamed` in place of a name

#### Scenario: Markup in a comment
- **WHEN** a comment contains HTML or Markdown
- **THEN** it is shown as plain text

### Requirement: Editors set how long feedback stays open
The Feedback screen SHALL let organiser owners and editors set the event's feedback window in whole hours after a session ends, and SHALL show it read-only to viewers.

#### Scenario: Change the window
- **WHEN** an editor sets the window to 48 and saves
- **THEN** the event stores 48 and the screen shows it

#### Scenario: Invalid value
- **WHEN** an editor enters a negative or non-whole number or one above the limit
- **THEN** nothing is saved and a label key explains why

#### Scenario: Viewer
- **WHEN** a viewer opens the screen
- **THEN** the window is shown but cannot be changed, and the database would refuse a change

### Requirement: Organisers see a session's code and editors can renew it
The manage session screens SHALL show each session's feedback code to every organiser role, and SHALL let owners and editors replace it with a newly generated one.

#### Scenario: See the code
- **WHEN** an organiser opens a session
- **THEN** its feedback code is shown so it can be passed to the speaker

#### Scenario: Renew
- **WHEN** an editor renews the code
- **THEN** the session has a new generated code and the old one no longer opens the form on devices that have refreshed

#### Scenario: Viewer
- **WHEN** a viewer opens a session
- **THEN** the code is shown but there is no renew control, and a direct attempt is refused

### Requirement: Other roles and events are denied
The manage app SHALL show feedback only to organisers of the open event and SHALL NOT expose it to attendees, speakers, or organisers of another event or organisation.

#### Scenario: Attendee
- **WHEN** an attendee requests the event's feedback
- **THEN** they receive only their own rows

#### Scenario: Another organisation
- **WHEN** an organiser of another organisation requests this event's feedback
- **THEN** they receive none
