# Spec Delta

## ADDED Requirements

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
