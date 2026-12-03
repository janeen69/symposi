# multi-factor-auth Specification

## Purpose

Defines how organisers enrol an authenticator app (TOTP) and step up to an AAL2 session, which the database requires before any organiser access, and how factor changes are protected.

## Requirements

### Requirement: Organisers enrol a TOTP factor
The system SHALL let a signed-in user enrol a TOTP authenticator and SHALL treat the factor as active only after they confirm one valid code. A factor that was never confirmed SHALL NOT raise any session to AAL2.

#### Scenario: Enrol and confirm
- **WHEN** a signed-in user starts enrolment, adds the secret to an authenticator and submits a valid code
- **THEN** the factor becomes verified and the session is AAL2

#### Scenario: Unconfirmed factor grants nothing
- **WHEN** a user starts enrolment but never submits a code
- **THEN** their sessions stay AAL1 and organiser operations are denied

#### Scenario: Wrong enrolment code
- **WHEN** a user submits an invalid code during enrolment
- **THEN** the factor stays unverified and the client receives the label key `auth.error.mfa_code_invalid`

### Requirement: Organiser access needs an AAL2 session
The system SHALL deny every organiser operation to a session that is not AAL2, even when the organiser membership exists, and SHALL let the person reach AAL2 by completing a TOTP challenge at sign-in.

#### Scenario: Challenge at sign-in
- **WHEN** an organiser with an active factor signs in and submits a valid TOTP code
- **THEN** the new session token carries AAL2 and organiser operations on their events succeed

#### Scenario: Organiser at AAL1 is denied
- **WHEN** an organiser with an active factor has only completed the first sign-in step
- **THEN** organiser operations are denied and the client is told to complete the challenge with the label key `auth.mfa.challenge_required`

#### Scenario: Organiser with no factor is sent to enrol
- **WHEN** an organiser with no enrolled factor holds an AAL1 session
- **THEN** organiser operations are denied and the client is told to enrol with the label key `auth.mfa.enrol_required`, while enrolment itself is allowed

#### Scenario: AAL2 on one event does not extend to others
- **WHEN** an organiser of event A with an AAL2 session requests data of event B they do not organise
- **THEN** no rows are returned and no organiser operation succeeds

### Requirement: Other roles do not need MFA
The system SHALL NOT require TOTP for attendees, speakers or sponsor staff, although they MAY enrol voluntarily.

#### Scenario: Attendee reads without a factor
- **WHEN** an attendee with no enrolled factor reads their event at AAL1
- **THEN** the request succeeds

#### Scenario: Voluntary enrolment by an attendee
- **WHEN** an attendee enrols and confirms a factor
- **THEN** it is accepted and grants them no additional access

### Requirement: TOTP attempts are limited
The system SHALL reject further TOTP verification attempts from a user or client after repeated failures within the configured window.

#### Scenario: Repeated wrong codes
- **WHEN** a client submits wrong TOTP codes more than the configured limit within the window
- **THEN** further attempts are rejected, including attempts with a correct code, until the window passes

### Requirement: Factor changes need AAL2
The system SHALL allow removing a verified factor only from an AAL2 session, so someone holding only the first sign-in step cannot disable MFA.

#### Scenario: Removal at AAL1 denied
- **WHEN** a user with a verified factor requests its removal from an AAL1 session
- **THEN** the request is rejected and the factor remains

#### Scenario: Removal at AAL2 allowed
- **WHEN** the same user requests removal from an AAL2 session
- **THEN** the factor is removed and later sessions stay AAL1 until a factor is enrolled again

#### Scenario: Cannot remove another user's factor
- **WHEN** a user requests removal of a factor belonging to another user
- **THEN** the request is rejected and that factor remains
