# sign-in Specification

## Purpose

Defines how a person signs in to Symposi with Google or an emailed one-time code, how their account is created on first sign-in, and how sessions behave, including offline and on sign-out.

## Requirements

### Requirement: Supported sign-in methods
The system SHALL let a person sign in with Google or with a numeric one-time code sent to their email address. It SHALL NOT use magic links, and the apps SHALL NOT offer password or other sign-in methods.

#### Scenario: Sign in with an email code
- **WHEN** a person requests a code for their address and enters the code they receive
- **THEN** they obtain a session at assurance level AAL1

#### Scenario: Email contains a code, not a link
- **WHEN** the sign-in email is rendered
- **THEN** it contains the numeric code and no sign-in link

#### Scenario: Sign in with Google
- **WHEN** a person completes Google sign-in with a confirmed Google email
- **THEN** they obtain a session at AAL1

#### Scenario: Password sign-in is not available for these accounts
- **WHEN** a client attempts password sign-in for an account created by code or Google
- **THEN** the attempt is rejected

#### Scenario: Password sign-up cannot bypass email proof
- **WHEN** a client signs up through the API with an email and password and never enters the emailed code
- **THEN** password sign-in is rejected as unconfirmed and the address stays unverified

### Requirement: First sign-in creates the account
The system SHALL create exactly one account, one global profile and one verified primary email for a person on first successful sign-in, and SHALL use the same account whenever the same verified email signs in again by either method.

#### Scenario: New person via email code
- **WHEN** an address with no account completes email-code sign-in
- **THEN** an account, a profile and a verified primary email row exist for it

#### Scenario: Requested but never entered
- **WHEN** a code is requested for a new address and never entered
- **THEN** that address has no verified email row and no email-only memberships are linked to it

#### Scenario: Same email by Google and by code
- **WHEN** a person who signed in by email code later signs in with Google using the same verified address
- **THEN** they reach the same account and no second profile is created

#### Scenario: Pre-account memberships link at first sign-in
- **WHEN** an address that has email-only memberships completes first sign-in
- **THEN** those memberships are linked to the new account

### Requirement: Sign-in codes are short-lived and attempt-limited
The system SHALL accept a sign-in code only once and only before it expires (10 minutes), SHALL limit code verification attempts per client, and SHALL reject a request for a new code to the same address sooner than 60 seconds after the previous one.

#### Scenario: Wrong code
- **WHEN** a person enters an incorrect code
- **THEN** sign-in is rejected and the client receives the label key `auth.error.code_invalid`

#### Scenario: Expired code
- **WHEN** a person enters a correct code after it has expired
- **THEN** sign-in is rejected with the same label key `auth.error.code_invalid`, because the identity provider reports wrong and expired codes identically

#### Scenario: Reused code
- **WHEN** a code that has already been used successfully is entered again
- **THEN** sign-in is rejected

#### Scenario: Too many verification attempts
- **WHEN** one client submits more wrong codes than the configured verification limit within its window
- **THEN** further attempts from that client are rejected, including with a correct code, until the window passes

#### Scenario: Request too soon
- **WHEN** a second code is requested for the same address within 60 seconds
- **THEN** the request is rejected with the label key `auth.error.too_many_requests` and no second email is sent

#### Scenario: One address cannot unlock another
- **WHEN** a code issued for address A is submitted for address B
- **THEN** sign-in is rejected and no session is created

### Requirement: Sessions persist, refresh and end cleanly
The system SHALL keep a signed-in session across app restarts, refresh it with rotating refresh tokens, and on sign-out revoke the refresh token and remove the stored session from the device.

#### Scenario: Session survives restart
- **WHEN** a signed-in person reopens the app before the refresh token expires
- **THEN** they are still signed in without entering a code

#### Scenario: Sign-out revokes the session
- **WHEN** a person signs out
- **THEN** the stored session is removed and the old refresh token can no longer obtain access

#### Scenario: Offline with a stored session
- **WHEN** the device is offline and the stored access token has expired
- **THEN** the client still reports the user as signed in from the stored session, defers the refresh until the network returns, and makes no data request meanwhile

### Requirement: Client role helpers are not authorisation
The system SHALL treat any role or assurance information read by the client as display convenience only. Access SHALL be decided by the database on every request.

#### Scenario: Tampered client claims organiser
- **WHEN** a client modified to claim an organiser role queries data of an event it is only an attendee of
- **THEN** the database denies the organiser operations

#### Scenario: User of another organisation is denied
- **WHEN** a signed-in organiser of organisation A requests data of an event in organisation B
- **THEN** no rows are returned

#### Scenario: Attendee at AAL1 is not blocked
- **WHEN** an attendee or speaker with an AAL1 session reads their event
- **THEN** the request succeeds
