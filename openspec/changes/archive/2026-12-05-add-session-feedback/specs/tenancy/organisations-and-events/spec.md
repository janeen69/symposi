# Spec Delta

## ADDED Requirements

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
