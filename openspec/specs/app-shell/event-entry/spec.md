# app-shell/event-entry Specification

## Purpose

Defines how a person signs in through the attendee and manage apps, is routed to an event by its slug, switches between events, passes the organiser MFA gate and sees the event's branding. The apps only present state; the database still decides access.

## Requirements

### Requirement: Sign-in screens offer only code and Google
Each app SHALL present a sign-in screen offering an emailed one-time code and Google. It SHALL NOT offer passwords or magic links, and SHALL show every message through its label key.

#### Scenario: Sign in with a code
- **WHEN** a signed-out person enters their email, requests a code and submits the code they receive
- **THEN** they are signed in and taken to where they were heading, or to their event list

#### Scenario: Wrong code
- **WHEN** a person submits an invalid or expired code
- **THEN** they stay on the sign-in screen and see the label `auth.error.code_invalid`

#### Scenario: Request too soon
- **WHEN** a person requests a second code within 60 seconds
- **THEN** they see the label `auth.error.too_many_requests` and no second code is requested

#### Scenario: Before sign-in the screen is neutral
- **WHEN** a signed-out person opens an event URL
- **THEN** the sign-in screen uses the neutral theme and registry-default labels, and reveals nothing about the event

### Requirement: Protected routes need a session
Each app SHALL send a signed-out person to the sign-in screen when they open a route that needs a session, and SHALL return them to that route after sign-in. The return target MUST be a relative path within the same app.

#### Scenario: Deep link while signed out
- **WHEN** a signed-out person opens `/e/{slug}` and then signs in
- **THEN** they land on `/e/{slug}`

#### Scenario: Unsafe return target
- **WHEN** the return target is an absolute URL, a protocol-relative address or a script URL
- **THEN** it is ignored and the person lands on their event list

#### Scenario: Sign-out
- **WHEN** a signed-in person signs out
- **THEN** the session is removed from the device and they are shown the sign-in screen

### Requirement: Start-up works offline from the stored session
The attendee app SHALL decide whether a person is signed in from the stored session without a network call, and SHALL make no data request while the stored access token is expired and the device is offline.

#### Scenario: Offline with an expired token
- **WHEN** the device is offline and the stored access token has expired
- **THEN** the app shows the signed-in shell, makes no data request, and refreshes the session when the network returns

#### Scenario: No stored session offline
- **WHEN** the device is offline and no session is stored
- **THEN** the sign-in screen is shown with the label `auth.error.generic` if a code is requested

### Requirement: Events are routed by slug
Each app SHALL address an event at `/e/{slug}`. It SHALL resolve the slug only among events the signed-in person can already read, and SHALL treat an unknown slug and an event the person cannot read identically.

#### Scenario: Member opens their event
- **WHEN** a member of a published or live event opens `/e/{slug}`
- **THEN** the event shell loads for that event

#### Scenario: Another organisation's event
- **WHEN** a person with no membership in an event opens its `/e/{slug}`
- **THEN** they see the same not-found state as for an unknown slug, with the label `shell.not_found.title`

#### Scenario: Draft event for an attendee
- **WHEN** an attendee or speaker opens the slug of a draft or archived event
- **THEN** they see the not-found state

#### Scenario: Same slug in two organisations
- **WHEN** a person can read two events with the same slug in different organisations
- **THEN** the app asks them to choose between them and mixes no data

### Requirement: Attendees switch between their events
The attendee app SHALL list the current events a person belongs to and let them move between them. Data and theme of one event MUST NOT be shown inside another.

#### Scenario: One event
- **WHEN** a person belongs to exactly one current event
- **THEN** they are taken straight to it after sign-in

#### Scenario: Several events
- **WHEN** a person belongs to several published or live events
- **THEN** they see a list of them and can open any one

#### Scenario: Switching
- **WHEN** a person switches from event A to event B
- **THEN** the shell shows B's name and branding and nothing loaded for A remains visible

#### Scenario: No events
- **WHEN** a person belongs to no current event
- **THEN** they see the empty state with the label `shell.events.empty_state`

#### Scenario: Revoked membership
- **WHEN** a person's membership of event A has been removed and they open `/e/{slug-of-A}`
- **THEN** they see the not-found state and A is absent from their list

### Requirement: Organisers need AAL2 before any organiser screen
The manage app SHALL show organiser screens only after the session is AAL2. An organiser with no verified factor SHALL be sent to enrolment, and one with a verified factor to the challenge. People who are not organisers of any event MUST see no organiser screen.

#### Scenario: Organiser with a factor
- **WHEN** an organiser with a verified factor signs in with a code
- **THEN** they see the challenge with the label `auth.mfa.challenge_required` and reach their events only after a valid TOTP code

#### Scenario: Organiser without a factor
- **WHEN** an organiser with no verified factor signs in
- **THEN** they see the label `auth.mfa.enrol_required` and can enrol and confirm a TOTP factor, after which they reach their events

#### Scenario: Wrong authenticator code
- **WHEN** an organiser submits an invalid authenticator code
- **THEN** they stay on the challenge with the label `auth.error.mfa_code_invalid`

#### Scenario: Attendee in the manage app
- **WHEN** a person who holds only attendee or speaker roles signs in to the manage app
- **THEN** they see the label `shell.manage.no_access` and no event data

#### Scenario: Gate is a convenience
- **WHEN** a client altered to skip the gate requests organiser data at AAL1
- **THEN** the database denies it

### Requirement: Organisers pick among their events
The manage app SHALL list the events the organiser holds a role in and let them open one. It SHALL show only events of that person, whatever their status, and MUST NOT show events of other organisations.

#### Scenario: Several events
- **WHEN** an AAL2 organiser of three events opens the manage app
- **THEN** they see those three events and can open any one

#### Scenario: Viewer role
- **WHEN** an organiser with the viewer role opens an event
- **THEN** the shell opens read-only navigation and offers no editing entry points

#### Scenario: Sibling organisation
- **WHEN** an organiser of organisation A looks for an event of organisation B
- **THEN** it is not listed and its slug shows the not-found state

### Requirement: Event branding is applied after the event loads
The shell SHALL show the event's name and apply its primary and accent colours once the event has loaded, and SHALL fall back to the neutral theme for any missing or invalid value. It MUST accept colours only as `#rrggbb` and MUST NOT apply an event's branding to another event. Logo and banner images are out of scope.

#### Scenario: Branded event
- **WHEN** an event with a primary colour and an accent colour loads
- **THEN** the shell shows its name and uses those colours

#### Scenario: Unbranded event
- **WHEN** an event has no branding
- **THEN** the shell uses the neutral theme

#### Scenario: Malformed colour
- **WHEN** a stored colour is not a six-digit hex value
- **THEN** it is ignored and the neutral colour is used

### Requirement: Layout adapts to each app's audience
The attendee shell SHALL be usable from a 360px viewport. The manage shell SHALL show a side menu beside the content from 1024px and a collapsible menu below it.

#### Scenario: Narrow attendee viewport
- **WHEN** the attendee app is opened at 360px wide
- **THEN** content and navigation fit without horizontal scrolling

#### Scenario: Wide manage viewport
- **WHEN** the manage app is opened at 1024px or wider
- **THEN** the side menu is shown beside the content

#### Scenario: Narrow manage viewport
- **WHEN** the manage app is opened below 1024px
- **THEN** the menu is collapsed behind a toggle

### Requirement: Event list and event open from the cache
The attendee app SHALL load the person's event list and the opened event through the local cache, so a person who has used the app online sees them offline and without waiting for the network on later visits.

#### Scenario: Event list offline
- **WHEN** a signed-in person with a populated cache opens the app offline
- **THEN** their events are listed from the cache, with the label key `shell.refresh.offline_stale` shown when the stored list is stale

#### Scenario: Nothing stored and offline
- **WHEN** a signed-in person with nothing stored opens the app offline
- **THEN** the offline state is shown with the label key `shell.offline.title`

#### Scenario: Event list refreshes in place
- **WHEN** the cached list is stale and the device is online
- **THEN** the list is shown immediately, a refresh indicator is visible, and the list updates when the refresh finishes
