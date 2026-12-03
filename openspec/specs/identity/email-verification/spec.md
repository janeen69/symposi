# email-verification Specification

## Purpose

Defines how a signed-in user proves ownership of an additional email address by entering a code sent to it, so the address becomes verified and any email-only memberships for it link to their account.

## Requirements

### Requirement: Request a code for an own unverified address
The system SHALL let a signed-in user request a verification code only for an unverified address on their own account, SHALL send the code only to that address, and SHALL derive the user from the session, never from the request.

#### Scenario: Request for own pending address
- **WHEN** a signed-in user requests a code for an unverified address they added
- **THEN** a code is sent to that address and a challenge is recorded

#### Scenario: Address belonging to another account
- **WHEN** a user requests a code for an address on another user's account
- **THEN** nothing is sent and the response is the same as for an unknown address

#### Scenario: Already verified address
- **WHEN** a user requests a code for an address that is already verified
- **THEN** nothing is sent and the response indicates it is already verified

#### Scenario: Not signed in
- **WHEN** a request arrives without a valid session
- **THEN** it is rejected and nothing is sent

### Requirement: Codes are short-lived, single-use and stored hashed
The system SHALL issue a 6-digit code that expires after 10 minutes and works once, SHALL store only a keyed hash of it, and SHALL void any earlier open challenge for the same address when a new code is issued.

#### Scenario: Code expires
- **WHEN** a correct code is submitted more than 10 minutes after it was issued
- **THEN** confirmation is rejected with the label key `auth.error.code_expired`

#### Scenario: Code is single use
- **WHEN** a code that has already confirmed an address is submitted again
- **THEN** it is rejected

#### Scenario: New request voids the old code
- **WHEN** a second code is requested for the same address
- **THEN** the first code no longer confirms the address

#### Scenario: Plain code is never stored
- **WHEN** the challenge rows are inspected by a privileged reader
- **THEN** only a hash is present and the code cannot be read back

### Requirement: Confirming a code verifies the address and links memberships
The system SHALL, on a correct unexpired code from the owning user, set the address verified, which links any email-only memberships matching it, and SHALL do nothing for a wrong code beyond counting the attempt.

#### Scenario: Correct code
- **WHEN** the owner submits the correct code for a pending address
- **THEN** the address is verified and email-only memberships for it are linked to the account

#### Scenario: Wrong code
- **WHEN** the owner submits a wrong code
- **THEN** the address stays unverified, the attempt is counted, and the response carries the label key `auth.error.code_invalid`

#### Scenario: Another user submits the code
- **WHEN** a different signed-in user submits a correct code for an address that is not theirs
- **THEN** it is rejected and nothing is verified

#### Scenario: Edited address voids the challenge
- **WHEN** a user edits the address of a row with an open challenge
- **THEN** the open challenge no longer confirms it

### Requirement: Attempts and requests are rate-limited
The system SHALL lock a challenge after 5 wrong attempts, SHALL allow at most 5 code requests per account per hour and one per address per 60 seconds, and SHALL reject requests above those limits.

#### Scenario: Lockout after five wrong codes
- **WHEN** five wrong codes are submitted for one challenge
- **THEN** that challenge is locked and even the correct code is rejected until a new code is requested

#### Scenario: Sixth request in an hour
- **WHEN** a user makes a sixth code request within an hour
- **THEN** it is rejected with the label key `auth.error.too_many_requests` and nothing is sent

#### Scenario: Request too soon for the same address
- **WHEN** a second request for the same address arrives within 60 seconds
- **THEN** it is rejected and no second email is sent

### Requirement: Challenge data is not accessible to clients
The system SHALL deny every client and anonymous read or write of verification challenges, so codes, hashes and attempt counts are reachable only by the two verification functions.

#### Scenario: User cannot read their own challenges
- **WHEN** a signed-in user selects from the challenge table
- **THEN** no rows are returned

#### Scenario: User cannot forge a challenge
- **WHEN** a signed-in user inserts or updates a challenge row
- **THEN** the operation is denied

#### Scenario: Other user or organisation denied
- **WHEN** a user of another event or organisation queries challenges
- **THEN** no rows are returned

#### Scenario: Anonymous denied
- **WHEN** an unauthenticated request selects from the challenge table
- **THEN** no rows are returned
