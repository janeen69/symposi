# event-memberships Specification

## Purpose

Defines per-event roles held as memberships, attendee records that exist before an account, linking by verified email, sponsor memberships, and the MFA requirement for organiser roles.

## Requirements

### Requirement: Roles are per-event memberships
The system SHALL grant access only through `event_memberships` rows, each scoped to one event and its organisation, carrying one or more roles from `attendee`, `speaker`, `organiser_owner`, `organiser_editor`, `organiser_viewer` and an attendee type. Roles SHALL NOT be stored as flags on the user or profile.

#### Scenario: One person, different roles in different events
- **WHEN** a user is `organiser_owner` of event A and `attendee` of event B
- **THEN** they have organiser access only to event A and attendee access only to event B

#### Scenario: One membership per person per event
- **WHEN** a second membership for the same user and event is inserted
- **THEN** the database rejects it with a uniqueness violation

#### Scenario: Empty or unknown role rejected
- **WHEN** a membership is saved with no roles or with an unknown role value
- **THEN** the database rejects the write

#### Scenario: Membership cannot cross organisations
- **WHEN** a membership is written with an organisation_id that differs from its event's organisation
- **THEN** the database rejects the write with a foreign key violation

### Requirement: Attendee type is an organiser-managed value
The system SHALL store attendee type on the membership as a reference, not a fixed list in code, and SHALL seed the defaults Delegate, VIP, Speaker, Exhibitor, Press and Staff per organisation.

#### Scenario: Type must belong to the same organisation
- **WHEN** a membership references an attendee type of a different organisation
- **THEN** the database rejects the write

### Requirement: Members read only their own memberships
The system SHALL let a user read their own membership rows, SHALL let organisers of an event read all memberships of that event, and SHALL deny reads of memberships of events the user does not belong to.

#### Scenario: Attendee sees only their own row
- **WHEN** an attendee selects from event_memberships
- **THEN** only rows with their own user id are returned

#### Scenario: Organiser sees the event's memberships
- **WHEN** an organiser of event A selects memberships of event A
- **THEN** all of its memberships are returned

#### Scenario: Cross-event and cross-organisation denial
- **WHEN** an organiser of event A selects memberships of event B, in the same or another organisation
- **THEN** no rows are returned

#### Scenario: Offline client can detect revocation
- **WHEN** an attendee's membership is removed and the app next syncs
- **THEN** the membership query no longer returns that event, so the app can clear its local data for it

### Requirement: Only owners and editors manage memberships
The system SHALL allow `organiser_owner` and `organiser_editor` of an event to create, update and delete `attendee` and `speaker` memberships in it, and only `organiser_owner` to grant or remove organiser roles. Nobody SHALL be able to change their own roles.

#### Scenario: Editor adds an attendee
- **WHEN** an `organiser_editor` with AAL2 inserts an attendee membership in their event
- **THEN** the insert succeeds

#### Scenario: Editor cannot grant organiser roles
- **WHEN** an `organiser_editor` inserts or updates a membership with an organiser role
- **THEN** the write is denied

#### Scenario: Owner grants an organiser role
- **WHEN** an `organiser_owner` with AAL2 grants `organiser_viewer` in their event
- **THEN** the write succeeds

#### Scenario: Self-promotion denied
- **WHEN** an attendee or an editor updates their own roles to include `organiser_owner`
- **THEN** the update is denied

#### Scenario: Viewer, attendee and speaker cannot manage
- **WHEN** an `organiser_viewer`, attendee or speaker writes to event_memberships
- **THEN** the write is denied

#### Scenario: Cross-event write denied
- **WHEN** an owner of event A inserts a membership into event B
- **THEN** the write is denied

#### Scenario: Last owner is protected
- **WHEN** a write would leave a published or live event with no `organiser_owner`
- **THEN** the write is rejected

### Requirement: Organiser roles require MFA
The system SHALL grant organiser-role access to data only when the session's assurance level is AAL2, and SHALL deny organiser operations at AAL1 even if the membership exists. Attendee and speaker access SHALL NOT require MFA.

#### Scenario: Organiser at AAL1 denied
- **WHEN** an `organiser_owner` with an AAL1 session updates their event
- **THEN** the update is denied

#### Scenario: Organiser at AAL2 allowed
- **WHEN** the same owner has an AAL2 session
- **THEN** the update succeeds

#### Scenario: Attendee at AAL1 allowed
- **WHEN** an attendee with an AAL1 session reads their event
- **THEN** the read succeeds

### Requirement: Memberships may exist before an account
The system SHALL allow a membership with no user id, identified by a normalised email address, so organisers or imports can register attendees before they have an account. At most one unlinked membership SHALL exist per email per event.

#### Scenario: Pre-account attendee created
- **WHEN** an organiser adds an attendee by email who has no account
- **THEN** a membership with null user id and that email is stored

#### Scenario: Duplicate email in an event rejected
- **WHEN** a second unlinked membership with the same email is added to the same event
- **THEN** the database rejects it

#### Scenario: Unlinked membership grants no access
- **WHEN** a user selects memberships or event data and no membership is linked to their user id
- **THEN** they receive nothing, regardless of the email on any unlinked row

### Requirement: Pre-account memberships link through a verified email
The system SHALL link an unlinked membership to a user only when its email matches a verified address on that user's account, and SHALL perform the link in a privileged server-side process (the database or a server function), never in client code. An unverified address SHALL NOT link or claim memberships.

#### Scenario: Link on verification
- **WHEN** a user verifies an address that matches unlinked memberships in several events
- **THEN** each of those memberships is linked to that user

#### Scenario: Any verified email matches
- **WHEN** an unlinked membership uses an address that the user later adds and verifies as a secondary email
- **THEN** the membership is linked

#### Scenario: Unverified email does not link
- **WHEN** a user adds an address matching an unlinked membership but has not verified it
- **THEN** the membership stays unlinked and no access is granted

#### Scenario: Client cannot link directly
- **WHEN** a signed-in user updates user_id on a membership to their own id
- **THEN** the update is denied

### Requirement: Removing a membership revokes access immediately
The system SHALL evaluate access from the current membership rows on every query, so deleting a membership or removing a role takes effect on the next request.

#### Scenario: Deleted membership loses access
- **WHEN** an attendee's membership is deleted
- **THEN** their next query for that event's data returns nothing

#### Scenario: Removed role loses privileges
- **WHEN** an editor's `organiser_editor` role is removed from their roles
- **THEN** their next write to that event is denied

### Requirement: Sponsor memberships are scoped to an event attendee
The system SHALL store `sponsor_memberships` with a user, sponsor, event and role from `team_lead`, `marketing_lead` or `booth_staff`, and SHALL require the user to hold an event membership in that same event. Each record carries organisation_id and event_id.

#### Scenario: Non-attendee rejected
- **WHEN** a sponsor membership is created for a user with no event membership in that event
- **THEN** the database rejects the write

#### Scenario: Sponsor role from another event rejected
- **WHEN** a sponsor membership references an event different from the sponsor's event
- **THEN** the database rejects the write

#### Scenario: Sponsor staff see only their own sponsor rows
- **WHEN** a `booth_staff` member selects sponsor memberships
- **THEN** only their own row and those of their own sponsor are returned, and rows of other sponsors or events are not

#### Scenario: Sponsor roles cannot manage memberships
- **WHEN** a `team_lead` writes to event_memberships or to roles of another sponsor
- **THEN** the write is denied

#### Scenario: Organisers manage sponsor memberships
- **WHEN** an `organiser_owner` or `organiser_editor` with AAL2 writes a sponsor membership in their event
- **THEN** the write succeeds, and the same write from an organiser of another event is denied

#### Scenario: Losing the event membership removes the sponsor membership
- **WHEN** a user's event membership is deleted
- **THEN** their sponsor memberships in that event are removed
