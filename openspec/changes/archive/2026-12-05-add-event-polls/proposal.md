# Proposal

## Why

Organisers cannot ask attendees a quick question ("Which topic next year?") and see the answer. The glossary names polls, and feedback, split from this change, showed the patterns to reuse.

## What Changes

This change delivers one capability: **organisers publish single-choice polls for an event, attendees vote once, and results are shown according to a rule the organiser picks.**

- New tables `polls`, `poll_options` and `poll_votes`. A poll may link to a session. Votes are one row per person and poll.
- A poll has a start time (when unset, the moment it is published) and an optional end time. It has four states, draft, published, ended and archived, and an editor can move it between any two, so an ended poll can be reopened. Before the start the attendee sees "not open" and cannot reach the voting screen.
- Per poll, the organiser chooses whether a vote can be changed and one of four results rules: always hidden, hidden until ended, visible after you have voted, always visible.
- Options are an organiser-ordered list, frozen (not their wording) once the poll has been published.
- Voting is online only: a vote is a direct call that the server accepts or refuses at once. A poll with no connection says so in the UI.
- The attendee app caches the event's polls, options and the person's own votes, so opening a poll with hidden results needs no request and a poll can be read, but not voted on, offline. Results are never cached.
- Attendee app: a Polls screen in the menu, and the polls linked to a session on its screen. Manage app: a Polls editor with a results view (totals).
- Label keys with English defaults for new attendee-facing text.

## Capabilities

### New Capabilities
- `polls/event-polls`: the tables, who may read and write them, the voting rules, the results rule and the totals function.
- `app-shell/attendee-polls`: the attendee Polls screen, voting, results, caching and the offline read-only behaviour.
- `manage/poll-editing`: organiser editing of polls and options, state changes, and viewing totals.

### Modified Capabilities
- `app-shell/attendee-schedule`: the session screen lists the polls linked to the session.

## Non-goals

- Multiple choice, free text, ranking, quizzes, voting without an account.
- Notifications, live speaker control, Realtime results.
- Export, charts, per-person vote lists.
- Offline voting: votes need a connection.

## Open decisions and assumptions

- Organisers see totals only, never who voted for what; an attendee reads only their own vote. Assumed, to keep votes secret; revisit if an organiser use case needs named votes.
- One row per person and poll with server timestamps, no history table. Audit history can be added with a trigger later without changing anything visible.
- Any state can move to any other. Votes are kept when a poll goes back to draft or is archived (attendees just stop seeing it), and answers stay frozen after the first publish so votes keep their meaning.

## Security and privacy

- A vote is personal data: only its author reads it, nobody else, organisers included. Totals come from a function that returns counts only and applies the poll's results rule, with organisers (AAL2) always allowed.
- Attendees read published and ended polls of their own event; drafts and archived polls are organiser-only. Only organiser editors and owners write polls and options.
- The server enforces membership, open state and the change rule, and checks the results rule on every read.
- Votes are deleted with the person, poll or event. Data export and retention must cover `poll_votes`.
- Organiser-written text is rendered as text. No `service_role`, Edge Function, Realtime or Storage.

## Impact

- Packages: `db` (tables, triggers, functions, migrations), `domain` (statuses, visibility values, limits, state helpers, label keys), `data-access` (`PollsRepository`), `offline` (three registry entries), `angular-core` (`PollStore`, cached reads, editor store), `ui` only if shared parts are needed.
- Apps: `attendee` (Polls screens, session link), `manage` (Polls editor, menu entry).
- Tests: pgTAP, unit, integration, e2e.
- Private platform repo: none required. Platform staff can read votes through database access.
