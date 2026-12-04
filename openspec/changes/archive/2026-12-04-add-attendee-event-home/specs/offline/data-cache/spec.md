# Spec Delta

## ADDED Requirements

### Requirement: An event's content is cached per table and refreshed together
The attendee app SHALL cache FAQ groups, FAQ entries, venues and information pages as four registered tables scoped to the event, each declaring its own timing, and SHALL refresh the four together when the person refreshes content or one of them is stale.

#### Scenario: Fresh content needs no request
- **WHEN** all four tables were refreshed less than their stale time ago
- **THEN** a read returns the stored rows and makes no request

#### Scenario: One stale table refreshes the set
- **WHEN** one of the four tables is stale and the device is online
- **THEN** the stored rows are returned at once, the four are refreshed, and each is replaced wholesale for that event

#### Scenario: Unpublished rows leave the device
- **WHEN** a row was unpublished or deleted and the tables refresh
- **THEN** the stored set for the event no longer contains it

#### Scenario: Content of another event is denied
- **WHEN** a person who is not a member of event B reads B's content tables
- **THEN** the refresh returns no rows, nothing is stored for B, and A's rows are never returned for B

#### Scenario: Content is removed with the event
- **WHEN** a refresh of the person's event list no longer contains an event
- **THEN** that event's stored content is removed with its other event-scoped data
