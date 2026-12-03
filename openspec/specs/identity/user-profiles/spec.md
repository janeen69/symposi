# user-profiles Specification

## Purpose

Defines the single global profile per person, its public and private fields, and the additional verified email addresses a person can link to their account.

## Requirements

### Requirement: One global profile per account
The system SHALL store exactly one profile per authenticated user, keyed by the user's auth id, and SHALL NOT create profiles per event or per organisation.

#### Scenario: Second profile rejected
- **WHEN** a second profile row is inserted for the same user id
- **THEN** the database rejects it with a uniqueness violation

#### Scenario: Owner reads and updates their profile
- **WHEN** a signed-in user selects or updates their own profile
- **THEN** the operation succeeds

#### Scenario: User cannot touch another profile
- **WHEN** a signed-in user updates or deletes a profile belonging to another user
- **THEN** the operation is denied and no row changes

### Requirement: Profile fields are split into public and private
The system SHALL hold avatar path, display name, job title, company, bio and LinkedIn handle as public fields, and preferences as private fields. Public and private fields SHALL be separately readable under different access rules.

#### Scenario: Private fields hidden from others
- **WHEN** any user other than the owner selects private profile fields
- **THEN** no private data is returned

#### Scenario: Private fields hidden from organisers
- **WHEN** an organiser of an event the profile owner belongs to selects private profile fields
- **THEN** no private data is returned

#### Scenario: Owner reads private fields
- **WHEN** the profile owner selects their private fields
- **THEN** the data is returned

### Requirement: Public profile is shared only within a common event
The system SHALL expose a person's public profile fields only to the owner and to users who hold a membership in a visible event that the owner also belongs to. Users with no shared event, and anonymous users, SHALL receive nothing.

#### Scenario: Co-attendee sees public fields
- **WHEN** two users hold memberships in the same live event and one selects the other's public profile
- **THEN** the public fields are returned

#### Scenario: Unrelated user denied
- **WHEN** a user with no membership in any event shared with the owner selects the owner's public profile
- **THEN** no row is returned

#### Scenario: Different events of the same organisation do not share profiles
- **WHEN** two users belong to different events of one organisation and share no event
- **THEN** neither can read the other's public profile

#### Scenario: Revoked membership removes visibility
- **WHEN** the only shared membership between two users is removed
- **THEN** their public profiles are no longer visible to each other

### Requirement: Users link additional email addresses
The system SHALL let a signed-in user add email addresses to their account in a `user_emails` table. Each address SHALL be stored normalised to lower case and be unique across all accounts, and starts unverified.

#### Scenario: Add an email
- **WHEN** a signed-in user adds a new address
- **THEN** a row is created with verified status false

#### Scenario: Address already used by another account
- **WHEN** a user adds an address that exists on another account, in any letter case
- **THEN** the database rejects it with a uniqueness violation

#### Scenario: Cannot read another user's emails
- **WHEN** a user selects from user_emails
- **THEN** only their own rows are returned

### Requirement: Email verification is performed by the platform
The system SHALL treat an address as verified only when set by a privileged server process after proof of ownership. A client SHALL NOT be able to mark an address verified, and an account's primary sign-in email SHALL be verified from first sign-in.

#### Scenario: Client cannot self-verify
- **WHEN** a signed-in user updates verified on their own user_emails row
- **THEN** the update is denied

#### Scenario: Primary email starts verified
- **WHEN** a user signs in for the first time with a confirmed email
- **THEN** a verified user_emails row exists for that address

#### Scenario: Editing an address resets verification
- **WHEN** a user changes the address on an existing row
- **THEN** the row becomes unverified until re-verified

### Requirement: Deleting an account removes personal data
The system SHALL delete the user's profile and email rows when the auth user is deleted, and SHALL retain event memberships only in a form that no longer identifies the person.

#### Scenario: Account deletion cascades
- **WHEN** an auth user is deleted
- **THEN** their profile and user_emails rows are removed and their memberships no longer reference a user id
