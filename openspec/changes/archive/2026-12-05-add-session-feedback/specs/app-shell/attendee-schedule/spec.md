# Spec Delta

## ADDED Requirements

### Requirement: The session screen offers feedback inside its window
The attendee app SHALL show a feedback entry on a session screen, labelled `feedback.open`, from the session's start until its end plus the event's feedback window, judged by the device clock, and SHALL show nothing to leave feedback outside that period.

#### Scenario: Before the session
- **WHEN** a person opens a session that has not started
- **THEN** there is no way to leave feedback

#### Scenario: During and after
- **WHEN** a person opens a session that has started and whose window has not closed
- **THEN** the feedback entry is shown

#### Scenario: Window closed
- **WHEN** the window has closed and the person has no feedback for the session
- **THEN** the screen shows the label key `feedback.closed` and no form

### Requirement: The form opens only after the session's code is entered
The attendee app SHALL ask for the session's code before showing the form, SHALL compare it on the device with the code in the cached session, ignoring case, spaces and hyphens, and SHALL NOT open the form for a wrong code.

#### Scenario: Correct code
- **WHEN** the person enters the session's code
- **THEN** the form for rating and comment opens

#### Scenario: Wrong code
- **WHEN** the person enters a different code
- **THEN** the form stays closed and the label key `feedback.code_wrong` is shown

#### Scenario: Offline
- **WHEN** the device is offline and the person enters the correct code
- **THEN** the form opens without any request

#### Scenario: Code not in the cache
- **WHEN** the cached session has no code yet, for example before the first refresh after an update
- **THEN** the screen shows the label key `feedback.code_unavailable` and no form

### Requirement: Feedback is a rating with an optional comment, saved through the outbox
The form SHALL ask for a rating from 1 to 5 and an optional comment, SHALL tell the person that organisers see their name, and on submit SHALL queue the write on the device first and show the feedback at once, online or offline.

#### Scenario: Submit online
- **WHEN** a person submits a rating and comment
- **THEN** it is shown as theirs at once and reaches the server

#### Scenario: Submit offline
- **WHEN** a person submits while offline
- **THEN** it is shown at once, the label key `feedback.pending` says it will be sent when back online, and it is sent on reconnect

#### Scenario: Name notice
- **WHEN** the form is shown
- **THEN** it displays the label key `feedback.notice.organisers_see_name`

#### Scenario: Rating required
- **WHEN** a person submits without a rating
- **THEN** nothing is queued and a label key asks for one

#### Scenario: Refused by the server
- **WHEN** a queued feedback is refused permanently, for example the session was unpublished
- **THEN** it is dropped, the screen no longer shows it as sent, and `feedback.error.not_sent` is shown

### Requirement: A person can see and change their own feedback while the window is open
The session screen SHALL show a person's own feedback, from the cache with queued writes applied on top, SHALL open the form pre-filled without asking for the code again, and SHALL show it read-only once the window has closed.

#### Scenario: Edit
- **WHEN** a person who has already given feedback opens the entry inside the window
- **THEN** the form opens with their rating and comment, without a code prompt, and a new submission replaces it

#### Scenario: After the window
- **WHEN** the window has closed
- **THEN** their feedback is shown read-only

#### Scenario: Only their own
- **WHEN** an organiser who is also an attendee opens the screen
- **THEN** only their own feedback is shown, not other people's

#### Scenario: Another event
- **WHEN** a person opens a session of an event they do not belong to
- **THEN** no feedback or code is shown

### Requirement: Feedback is available offline and follows the sign-in
The attendee app SHALL keep the person's own feedback of the open event in the offline cache, read with the schedule, and SHALL clear it, and drop unsent feedback, on sign-out or when the person loses access to the event.

#### Scenario: Offline reading
- **WHEN** the device is offline
- **THEN** the person's own feedback is still shown

#### Scenario: Sign-out
- **WHEN** a person signs out with feedback still queued
- **THEN** the queue and cached feedback are empty and the next person never has it sent
