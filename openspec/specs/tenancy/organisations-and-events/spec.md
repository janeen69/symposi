# organisations-and-events Specification

## Purpose

Defines organisations (tenants) and events (editions) as the scoping units for all Symposi data, including event status, timezone and branding, and who may read or change them.

## Requirements

### Requirement: Organisations are the tenant boundary
The system SHALL store each organisation as a row in a shared table, with a unique identifier and a unique slug. Organisations SHALL NOT be created, renamed or deleted by organisers or attendees.

#### Scenario: Organiser cannot create an organisation
- **WHEN** an authenticated organiser inserts a row into organisations
- **THEN** the insert is denied

#### Scenario: Duplicate slug is rejected
- **WHEN** a privileged process inserts an organisation whose slug already exists
- **THEN** the database rejects the insert with a uniqueness violation

#### Scenario: Organisation visibility is limited to members
- **WHEN** a user with no membership in any event of organisation A selects from organisations
- **THEN** organisation A is not returned

### Requirement: Events belong to one organisation
The system SHALL store each event with a required organisation_id, a slug unique within its organisation, a name, start and end dates, and an IANA timezone. Events SHALL NOT be created or deleted by organisers.

#### Scenario: Organiser cannot create an event
- **WHEN** an organiser of organisation A inserts a row into events
- **THEN** the insert is denied

#### Scenario: Invalid timezone is rejected
- **WHEN** an event is saved with a timezone that is not a valid IANA zone name
- **THEN** the database rejects the write

#### Scenario: End before start is rejected
- **WHEN** an event is saved with an end date earlier than its start date
- **THEN** the database rejects the write

### Requirement: Events have a controlled status lifecycle
The system SHALL give each event exactly one status from `draft`, `published`, `live` or `archived`, defaulting to `draft`. The status list is fixed by the platform and SHALL NOT be organiser-editable.

#### Scenario: Default status
- **WHEN** an event is created without a status
- **THEN** its status is `draft`

#### Scenario: Unknown status is rejected
- **WHEN** an event is saved with a status outside the allowed values
- **THEN** the database rejects the write

### Requirement: Draft and archived events are hidden from attendees
The system SHALL return an event to an attendee or speaker only when its status is `published` or `live` and the user holds a membership in it. Organisers SHALL see events they hold an organiser membership in at every status.

#### Scenario: Attendee cannot see a draft event
- **WHEN** an attendee with a membership in a `draft` event selects from events
- **THEN** that event is not returned

#### Scenario: Attendee sees a live event they belong to
- **WHEN** an attendee with a membership in a `live` event selects from events
- **THEN** that event is returned

#### Scenario: Organiser sees their draft event
- **WHEN** an organiser with a membership in a `draft` event selects from events
- **THEN** that event is returned

#### Scenario: Archived event is not visible to attendees
- **WHEN** an event becomes `archived`
- **THEN** attendee and speaker members no longer receive it, while organiser members still do

### Requirement: Organisers manage only the events they hold a role in
The system SHALL allow `organiser_owner` and `organiser_editor` members of an event to update its branding and details, SHALL deny updates from `organiser_viewer`, attendees, speakers and sponsor roles, and SHALL deny any organiser access to events of which they are not a member, including other events in the same organisation. Changing event status is reserved to `organiser_owner`.

#### Scenario: Editor updates branding
- **WHEN** an `organiser_editor` with AAL2 updates the logo path of their event
- **THEN** the update succeeds

#### Scenario: Viewer cannot update
- **WHEN** an `organiser_viewer` updates their event
- **THEN** the update is denied

#### Scenario: Editor cannot change status
- **WHEN** an `organiser_editor` updates the status of their event
- **THEN** the update is denied

#### Scenario: Organiser denied on another event in the same organisation
- **WHEN** an organiser with a membership only in event A updates event B of the same organisation
- **THEN** the update is denied and no row changes

#### Scenario: Organiser denied on another organisation
- **WHEN** an organiser of organisation A selects or updates an event of organisation B
- **THEN** no row is returned or changed

#### Scenario: Attendee and speaker cannot edit
- **WHEN** an attendee or speaker updates an event
- **THEN** the update is denied

#### Scenario: Sponsor roles cannot edit
- **WHEN** a sponsor team lead who is not an organiser updates an event
- **THEN** the update is denied

### Requirement: Event branding is organiser-configured
The system SHALL store per-event branding: display name, start and end dates, logo and banner object paths, and primary and accent colours. Image fields SHALL hold Storage object paths, never image data.

#### Scenario: Colour format is validated
- **WHEN** an organiser saves a colour that is not a valid hex value
- **THEN** the write is rejected

#### Scenario: Image bytes are not accepted
- **WHEN** an organiser saves a logo value that is not a storage object path
- **THEN** the write is rejected

### Requirement: Every event row family is tenant-scoped and indexed
The system SHALL require organisation_id on every tenant-owned table, and event_id on every event-owned table, each indexed. Event-owned tables SHALL reference events by a composite key that includes organisation_id so a row cannot point to an event of a different organisation.

#### Scenario: Cross-organisation reference is rejected
- **WHEN** a row is written with organisation_id A and an event_id belonging to organisation B
- **THEN** the database rejects the write with a foreign key violation

### Requirement: Access to tenant tables is denied by default
The system SHALL enable row level security on every table and SHALL deny all access to anonymous users and to authenticated users without an applicable policy.

#### Scenario: Anonymous read denied
- **WHEN** an unauthenticated request selects from any core table
- **THEN** no rows are returned

#### Scenario: Table without policy is flagged
- **WHEN** the pgTAP suite runs against the schema
- **THEN** it fails if any table lacks row level security or has no policy

### Requirement: An event sets how long feedback stays open
The system SHALL store, per event, the number of whole hours after a session ends during which feedback is open, SHALL default it to 24, SHALL accept values from 0 to 720, and SHALL let only organiser owners and editors of the event change it.

#### Scenario: Default
- **WHEN** an event is created or already exists
- **THEN** its feedback window is 24 hours

#### Scenario: Editor changes it
- **WHEN** an organiser editor of the event sets the window to 48
- **THEN** the event stores 48

#### Scenario: Out of range
- **WHEN** a value below 0 or above 720 is stored
- **THEN** the database refuses it

#### Scenario: Viewer, attendee or another organisation
- **WHEN** a viewer, an attendee or an organiser of another organisation tries to change it
- **THEN** the change is refused or affects nothing
