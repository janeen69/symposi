# dev-tooling/local-dev-login Specification

## Purpose

Lets a developer sign in as a demo attendee or organiser against the local stack in one command, with MFA that survives a database reset, without weakening any production sign-in rule.

## Requirements

### Requirement: Seeded demo accounts survive a reset
The local seed SHALL create the demo attendee and demo organiser as confirmed Auth accounts, SHALL link their existing demo memberships, and SHALL give the demo organiser one verified TOTP factor with a fixed, documented, development-only secret. Re-running the seed SHALL produce the same accounts and the same secret.

#### Scenario: Organiser MFA after reset
- **WHEN** a developer runs the database reset and signs in as the demo organiser with a code computed from the documented secret
- **THEN** the session is AAL2 and the organiser's events are readable

#### Scenario: Demo memberships are linked
- **WHEN** the seed has run
- **THEN** the demo attendee and organiser memberships are linked to their accounts and grant their roles without further verification

#### Scenario: Attendee has no factor
- **WHEN** a developer signs in as the demo attendee
- **THEN** the session needs no MFA and organiser operations are denied

### Requirement: A command signs in as a demo persona
The system SHALL provide a local command that, given a persona name or demo email, requests the sign-in code through Auth, reads it from the local Mailpit, verifies it through Auth, and for a persona with a factor completes the TOTP challenge, then outputs the session and a way to place it in the browser's storage.

#### Scenario: Attendee sign-in
- **WHEN** a developer runs the command for the demo attendee with the stack and Mailpit running
- **THEN** it outputs an AAL1 session for that account

#### Scenario: Organiser sign-in
- **WHEN** a developer runs the command for the demo organiser
- **THEN** it outputs an AAL2 session

#### Scenario: Stack not running
- **WHEN** Auth or Mailpit cannot be reached
- **THEN** the command exits non-zero with a message saying which one, and outputs no session

### Requirement: The helper works only against a local stack
The command SHALL refuse to run unless the Supabase URL and Mailpit address are loopback addresses, SHALL use only the anon key, and SHALL NOT change any Auth, RLS or AAL2 behaviour. The seed SHALL NOT be applied to hosted environments.

#### Scenario: Non-local URL
- **WHEN** the configured Supabase URL is not localhost, 127.0.0.1 or ::1
- **THEN** the command exits non-zero before sending any request

#### Scenario: Organiser access still needs AAL2
- **WHEN** a developer holds only an AAL1 session for the demo organiser
- **THEN** organiser operations are still denied by the database

#### Scenario: Another event's data stays denied
- **WHEN** the demo organiser at AAL2 requests data of an event they do not organise
- **THEN** access is denied
