# app-shell/attendee-schedule Specification

## Purpose

Defines the attendee screens for an event's published schedule: a day-by-day list, a track filter and a session screen, readable offline, all in the event's time zone.

## Requirements

### Requirement: The side menu reaches the schedule
The attendee app SHALL add a Schedule entry (label key `schedule.title`, with an icon) to the event's side menu, after the event home and before the information pages, opening the schedule at `/e/{slug}/schedule`.

#### Scenario: Open the schedule
- **WHEN** a member chooses Schedule in the menu
- **THEN** the schedule screen of that event opens and the menu closes

### Requirement: The schedule lists published sessions by day
The schedule screen SHALL show the event's published sessions grouped by day in the event's time zone, in start order (then end, then title), with each session's start and end time, title, room, track and type when set, SHALL name the zone with the label key `schedule.time_zone`, and SHALL show a day selector when the event has more than one day with sessions. A session whose end is on a later day SHALL appear on its start day.

#### Scenario: Two days
- **WHEN** published sessions exist on two days
- **THEN** the screen shows a selector for the two days and lists the first day's sessions in time order

#### Scenario: Unpublished and other events
- **WHEN** drafts exist, or another event has sessions
- **THEN** none of them appear

#### Scenario: Event-local time
- **WHEN** a member in another time zone opens the schedule of a London event
- **THEN** times are shown in London time with the zone named

#### Scenario: Empty
- **WHEN** the event has no published sessions
- **THEN** the screen shows the label key `schedule.empty_state`

#### Scenario: Hostile text
- **WHEN** a title or room name contains markup
- **THEN** it is shown as text and nothing runs

### Requirement: Sessions can be filtered by track
The schedule screen SHALL offer a filter with an "all tracks" choice (`schedule.all_tracks`) and one choice per track that has a published session, and SHALL show only the matching sessions when one is chosen.

#### Scenario: Filter
- **WHEN** a member chooses the track "Engineering"
- **THEN** only sessions of that track are listed, and choosing all tracks lists every session again

#### Scenario: No match on a day
- **WHEN** the chosen track has nothing on the selected day
- **THEN** the screen shows the label key `schedule.day_empty`

### Requirement: A session screen shows its detail and speakers
Opening a session SHALL show its title, day and times in the event's zone, room, track and type when set, its abstract rendered from the Markdown tree, and its published speakers in order with name, job title, company and biography rendered from the Markdown tree. An unpublished or unknown session SHALL show the label key `schedule.session.not_found`.

#### Scenario: Session with speakers
- **WHEN** a member opens a session with two published speakers and one unpublished
- **THEN** the two published speakers are shown in order and the third is not

#### Scenario: Not found
- **WHEN** a member opens the address of a draft or of another event's session
- **THEN** the screen shows `schedule.session.not_found` and nothing of the other event

#### Scenario: Unsafe abstract
- **WHEN** an abstract contains a script tag or a `javascript:` link
- **THEN** it is shown as text and nothing runs

### Requirement: The schedule works offline and shows freshness
The schedule screens SHALL read the event's schedule from the device cache first and refresh it when stale, SHALL store tracks, rooms, session types, speakers, sessions and session links together for the event, SHALL offer a refresh button that is refused for the minimum interval after an attempt, and SHALL show the label key `shell.refresh.offline_stale` when stale and offline. A refresh SHALL replace the event's stored schedule, so unpublished or deleted rows disappear.

#### Scenario: Stored schedule offline
- **WHEN** a member who has opened the schedule online opens it offline
- **THEN** the stored schedule is shown at once

#### Scenario: Nothing stored offline
- **WHEN** a member opens the schedule offline for the first time
- **THEN** the screen shows the offline message and no list

#### Scenario: Unpublished session disappears
- **WHEN** an organiser unpublishes a session and the member refreshes
- **THEN** the session is gone from the list and from the device

#### Scenario: Sign-out and revoked access
- **WHEN** the member signs out, or loses access to the event and the event list refreshes
- **THEN** the stored schedule is removed

### Requirement: The schedule is limited to the open event
The schedule screens SHALL show only the open event's data and the person's access, and switching events SHALL leave nothing of the previous event.

#### Scenario: Switch events
- **WHEN** a member with two events switches from one to the other
- **THEN** the second event's schedule shows none of the first event's sessions or speakers

### Requirement: Sessions can be bookmarked from the schedule and the session screen
The attendee app SHALL show a toggle on each session in the schedule and on the session screen that adds or removes the person's bookmark, SHALL show the new state at once whether online or offline, and SHALL name its action with the label keys `schedule.bookmark.add` and `schedule.bookmark.remove`.

#### Scenario: Bookmark online
- **WHEN** a member taps the toggle on a session
- **THEN** the session shows as bookmarked at once and the change reaches the server

#### Scenario: Bookmark offline
- **WHEN** a member taps the toggle while offline
- **THEN** the session shows as bookmarked, and the label key `schedule.bookmark.pending` says it will be saved when back online

#### Scenario: Remove
- **WHEN** a member taps the toggle on a bookmarked session
- **THEN** the bookmark is removed at once

#### Scenario: Bookmarks of another event
- **WHEN** a member switches events
- **THEN** the toggles show only that event's bookmarks

### Requirement: My schedule shows only bookmarked sessions
The schedule screen SHALL offer a "My schedule" filter (label key `schedule.mine`) that lists only the person's bookmarked published sessions, grouped by day like the full schedule, and SHALL show the label key `schedule.mine_empty` when there are none.

#### Scenario: Filter on
- **WHEN** a member with two bookmarks turns the filter on
- **THEN** only those two sessions are listed, by day

#### Scenario: Nothing bookmarked
- **WHEN** a member with no bookmarks turns the filter on
- **THEN** the screen shows `schedule.mine_empty`

#### Scenario: Unpublished session
- **WHEN** a bookmarked session is unpublished and the schedule is refreshed
- **THEN** it no longer appears in the schedule or in My schedule

#### Scenario: Works offline
- **WHEN** a member who has opened the schedule opens My schedule offline
- **THEN** their stored and pending bookmarks are shown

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

### Requirement: The session screen lists the session's polls
The attendee app SHALL show on a session screen the published and ended polls linked to that session, each with its state and a way to open it, from the cache and without any request.

#### Scenario: Linked polls
- **WHEN** a person opens a session that has linked polls
- **THEN** they see each poll's question and state and can open the poll

#### Scenario: None linked
- **WHEN** a session has no linked poll or only drafts or archived ones
- **THEN** no polls section is shown

#### Scenario: Offline
- **WHEN** the device is offline
- **THEN** the linked polls are still listed from the cache
