# app-shell/attendee-polls Specification

## Purpose

Defines the attendee Polls screens: finding a poll, seeing whether it is open, voting, seeing results when the poll allows it, and what works without a connection.

## Requirements

### Requirement: The menu reaches a Polls screen listing the event's polls
The attendee app SHALL show a Polls entry in the in-event menu, labelled `polls.title`, opening a list of the event's published and ended polls with the state of each: not open, open, voted, or closed.

#### Scenario: List
- **WHEN** a person opens Polls
- **THEN** they see each poll's question and its state, ordered by when it opens

#### Scenario: Draft or archived
- **WHEN** an organiser moves a poll to draft or archived
- **THEN** the poll is gone from the list, from its session and from the device after the next refresh

#### Scenario: Ended or reopened
- **WHEN** an organiser ends a poll, or reopens it
- **THEN** after the next refresh the list shows it as closed, or as open again with the person's earlier vote

#### Scenario: Empty
- **WHEN** the event has no published polls
- **THEN** the screen shows the label key `polls.none`

#### Scenario: Another event
- **WHEN** a person opens the polls of an event they do not belong to
- **THEN** they see none

### Requirement: A poll that has not started cannot be opened for voting
The Polls list SHALL show a poll before its start time as not open, labelled `polls.not_open`, with its start time in the event's zone, and SHALL NOT offer the voting screen for it.

#### Scenario: Not open
- **WHEN** a person sees a poll whose start time is in the future
- **THEN** it shows `polls.not_open` and cannot be opened to vote

#### Scenario: Opens while the screen is shown
- **WHEN** the start time passes while the list is shown
- **THEN** the poll becomes openable without leaving the screen

### Requirement: A person votes for one answer, online
The voting screen SHALL list the answers in the organiser's order, let the person pick exactly one and send it at once, show the result of the call, and SHALL NOT queue a vote for later.

#### Scenario: Vote
- **WHEN** a person picks an answer and confirms on an open poll
- **THEN** the vote is sent, the screen shows the answer as theirs, and it is kept on the device

#### Scenario: No connection
- **WHEN** the device cannot reach the server
- **THEN** voting is disabled with the label key `polls.needs_connection` and nothing is queued

#### Scenario: Refused
- **WHEN** the server refuses the vote because the poll closed, has not opened, or the person has already voted
- **THEN** the screen shows the matching `polls.error.*` label key and the earlier state is kept

#### Scenario: Double tap
- **WHEN** a person confirms twice
- **THEN** one vote exists

### Requirement: Changing a vote follows the poll's setting
The voting screen SHALL offer to change the vote only while the poll is open and allows it, and otherwise SHALL show the person's answer read-only.

#### Scenario: Change allowed
- **WHEN** a person who has voted opens an open poll that allows changes
- **THEN** their answer is selected and a new answer can be sent

#### Scenario: Change not allowed
- **WHEN** a person who has voted opens a poll that does not allow changes
- **THEN** their answer is shown with no way to change it

### Requirement: Results follow the poll's rule and are always asked of the server
The screen SHALL ask for the totals only when the cached poll and the person's own vote say they may be shown, SHALL show the label key for the reason otherwise, and SHALL never keep totals on the device.

#### Scenario: Hidden by the rule
- **WHEN** a poll's rule hides the results for now
- **THEN** the screen shows `polls.results.hidden_always`, `polls.results.hidden_until_closed` or `polls.results.hidden_until_voted` as fits, and sends no request for totals

#### Scenario: Shown
- **WHEN** the rule allows the totals
- **THEN** the screen requests them and shows a count and share per answer, in the organiser's order

#### Scenario: Refused by the server
- **WHEN** the server refuses the totals although the device expected to show them, for example the poll was changed
- **THEN** the screen shows the hidden state and refreshes the poll

#### Scenario: No connection
- **WHEN** the totals are allowed but the device is offline
- **THEN** the screen shows `polls.needs_connection` in place of the totals

### Requirement: Polls and the person's own votes are cached and readable offline
The attendee app SHALL keep the event's polls, their answers and the person's own votes in the offline cache, read cache-first and refreshed when stale or on request, and SHALL write the person's vote to the cache when the server accepts it.

#### Scenario: Opening a poll with hidden results
- **WHEN** a person reopens a poll they voted on and the cache is fresh
- **THEN** the screen shows the poll and their answer without any request

#### Scenario: Stale cache
- **WHEN** the cached polls are stale and the device is online
- **THEN** the screen shows them at once and refreshes them in the background

#### Scenario: Offline reading
- **WHEN** the device is offline
- **THEN** the polls and the person's own votes are still shown, and voting and totals show `polls.needs_connection`

#### Scenario: Sign-out and lost access
- **WHEN** the person signs out or loses access to the event
- **THEN** the cached polls, answers and votes are removed

### Requirement: Poll text is shown as text
The attendee app SHALL render questions and answers as plain text, never as markup.

#### Scenario: Markup in a question
- **WHEN** a question or answer contains HTML
- **THEN** it is shown as text and nothing runs
