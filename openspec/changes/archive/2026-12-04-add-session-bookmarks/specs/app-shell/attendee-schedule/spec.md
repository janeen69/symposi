# Spec Delta

## ADDED Requirements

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
