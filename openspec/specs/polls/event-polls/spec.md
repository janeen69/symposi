# polls/event-polls Specification

## Purpose

Defines polls an organiser asks of an event's attendees: single-choice questions with an ordered list of answers, one vote per person, a start and optional end, and a results rule enforced by the database.

## Requirements

### Requirement: A poll belongs to an event and has ordered answers
The system SHALL store polls per event, each with a question, a state of draft, published, ended or archived, an optional link to a session of the same event, and at least two answers in an organiser-chosen order.

#### Scenario: Create
- **WHEN** an organiser editor creates a poll with a question and two answers
- **THEN** the poll is stored as a draft with the answers in the given order

#### Scenario: Session of another event
- **WHEN** a poll is linked to a session of a different event
- **THEN** the database refuses it

#### Scenario: Session removed
- **WHEN** the linked session is deleted
- **THEN** the poll stays and is no longer linked

### Requirement: An editor can set a poll to any of its four states
The system SHALL give a poll one of four states, draft, published, ended or archived, SHALL let an organiser owner or editor move it from any state to any other, and SHALL record the time it was first published.

#### Scenario: Publish
- **WHEN** an editor publishes a draft poll for the first time
- **THEN** the poll records when it was published

#### Scenario: Reopen
- **WHEN** an editor moves an ended poll back to published
- **THEN** it accepts votes again, with its earlier votes kept, and the first publish time is unchanged

#### Scenario: Back to draft or archived
- **WHEN** an editor moves a published poll to draft or archived
- **THEN** its votes are kept and attendees no longer see it

#### Scenario: Any move
- **WHEN** an editor moves a poll from draft straight to archived, or from archived to published
- **THEN** the change is stored

#### Scenario: Not an editor
- **WHEN** a viewer, an attendee or an organiser of another organisation changes a poll's state
- **THEN** it is refused or affects nothing

#### Scenario: Too few answers
- **WHEN** a poll with fewer than two answers is set to published, ended or archived
- **THEN** the database refuses it

### Requirement: A poll is closed when it is ended or its end time has passed
The system SHALL treat a published poll as closed once its end time has passed, and an ended poll as closed whatever its end time, and SHALL accept votes only on a published poll that is open and not closed.

#### Scenario: End time passes
- **WHEN** a published poll's end time has passed
- **THEN** it is closed for voting and its stored state is unchanged

#### Scenario: Ended by hand
- **WHEN** an editor ends a published poll before its end time
- **THEN** it is closed for voting at once

#### Scenario: Reopened with a past end time
- **WHEN** an ended poll whose end time has passed is set back to published without changing the end time
- **THEN** it is still closed for voting

### Requirement: A poll opens at its start time
The system SHALL treat a poll as open from its start time, or from the time it was published when it has no start time, until it is closed, and SHALL refuse an end time that is not after the start time.

#### Scenario: No start time
- **WHEN** a poll with no start time is published
- **THEN** it is open from that moment

#### Scenario: Start in the future
- **WHEN** a published poll's start time has not come
- **THEN** it is not open and a vote is refused

#### Scenario: End before start
- **WHEN** an end time not after the start time is stored
- **THEN** the database refuses it

### Requirement: Answers are frozen once a poll has been published
The system SHALL allow answers to be added, removed and reordered only until the poll is first published, whatever its state afterwards, and SHALL allow the wording of an answer to be corrected afterwards.

#### Scenario: Add after publishing
- **WHEN** an editor adds or removes an answer of a poll that has been published, even if it is back in draft
- **THEN** the database refuses it

#### Scenario: Reorder after publishing
- **WHEN** an editor changes the order of the answers of a poll that has been published
- **THEN** the database refuses it

#### Scenario: Correct a typo
- **WHEN** an editor changes the text of an answer of a poll that has been published
- **THEN** the change is stored and the votes stay with that answer

### Requirement: Attendees read published and ended polls of their event; organisers read all
The system SHALL let an attendee or speaker of an event read the published and ended polls of that event with their answers, SHALL let organisers of the event read all of them including drafts, and SHALL let nobody else read any.

#### Scenario: Attendee
- **WHEN** an attendee reads the polls of their event
- **THEN** they receive the published and ended ones, and no drafts or archived polls

#### Scenario: Organiser
- **WHEN** an organiser at AAL2 reads the polls of their event
- **THEN** they receive every poll in every state

#### Scenario: Another event or organisation
- **WHEN** a person who is not a member of the event, or an organiser of another organisation, reads its polls
- **THEN** they receive none

#### Scenario: Anonymous
- **WHEN** an anonymous caller reads polls
- **THEN** they receive none

### Requirement: Only organiser editors write polls
The system SHALL let only organiser owners and editors of the event, at AAL2, create, change and delete polls and their answers.

#### Scenario: Editor
- **WHEN** an editor changes a poll of their event
- **THEN** the change is stored

#### Scenario: Viewer, attendee or another organisation
- **WHEN** a viewer, an attendee, a speaker or an organiser of another organisation tries to write a poll or an answer
- **THEN** the change is refused or affects nothing

#### Scenario: Delete
- **WHEN** an editor deletes a poll
- **THEN** its answers and votes are deleted with it

### Requirement: A person votes once per poll
The system SHALL store at most one vote per person and poll, naming an answer of that poll, accepted only from a member of the event while the poll is published, open and not closed.

#### Scenario: First vote
- **WHEN** an attendee votes on an open poll
- **THEN** the vote is stored with the server's time

#### Scenario: Not open yet, closed or unavailable
- **WHEN** an attendee votes before the start, after the poll is closed or ended, or on a draft or archived poll
- **THEN** the vote is refused with a distinct error for not open, closed or unavailable

#### Scenario: Answer of another poll
- **WHEN** a vote names an answer that belongs to a different poll
- **THEN** the database refuses it

#### Scenario: Not a member
- **WHEN** a person who is not a member of the event votes
- **THEN** the vote is refused

### Requirement: A vote can be changed only when the poll allows it
The system SHALL let a person replace their vote only while the poll is open and the poll allows changing votes, and otherwise SHALL keep the first vote.

#### Scenario: Change allowed
- **WHEN** a person votes again on an open poll that allows changes
- **THEN** their vote is replaced and its update time moves

#### Scenario: Change not allowed
- **WHEN** a person votes again on a poll that does not allow changes
- **THEN** the vote is refused with a distinct error and the first vote stays

#### Scenario: Same answer again
- **WHEN** a person repeats the answer they already gave, for example by a double tap, on an open poll
- **THEN** the call succeeds and nothing changes

### Requirement: A vote is private to its author
The system SHALL let a person read only their own votes, SHALL NOT let anyone else read any vote, including organisers and speakers, and SHALL delete votes with the person, the poll or the event.

#### Scenario: Another attendee
- **WHEN** an attendee reads votes of their event
- **THEN** they receive only their own

#### Scenario: Organiser
- **WHEN** an organiser reads the votes table
- **THEN** they receive none except their own as an attendee

#### Scenario: Cascade
- **WHEN** the poll, the event or the person's account is deleted
- **THEN** the person's votes on it are deleted

### Requirement: Results are counts, shown by the poll's rule
The system SHALL offer per-poll totals (votes per answer and in all) through a function that returns counts only, SHALL apply the poll's results rule (never, after the poll is closed, after the person has voted, always) to attendees, and SHALL always return them to organisers at AAL2 of the event.

#### Scenario: Always
- **WHEN** an attendee asks for the totals of a poll whose rule is always
- **THEN** they receive the count of every answer, with zero for answers without votes

#### Scenario: After voting
- **WHEN** a person who has not voted asks, and then asks again after voting
- **THEN** the first request is refused and the second returns the totals

#### Scenario: After closing
- **WHEN** an attendee asks while the poll is open, and again after it is ended or its end has passed
- **THEN** the first request is refused and the second returns the totals

#### Scenario: Never
- **WHEN** an attendee asks for a poll whose rule is never
- **THEN** the request is refused, whatever the poll's state

#### Scenario: Organiser
- **WHEN** an organiser at AAL2 asks for any poll of their event
- **THEN** they receive the totals whatever the rule

#### Scenario: Draft, archived, another event or no membership
- **WHEN** an attendee asks for a draft or archived poll, or a person outside the event asks
- **THEN** the request is refused and no counts are returned

### Requirement: Poll errors are reported by label key
The data layer SHALL report refusals with label keys, never raw database messages, and SHALL send no request for input it knows is invalid.

#### Scenario: Refused vote
- **WHEN** the server refuses a vote because the poll is not open, closed, or already voted
- **THEN** the caller receives the matching label key

#### Scenario: Empty question
- **WHEN** a poll with a blank question is saved
- **THEN** no request is sent and a label key explains why
