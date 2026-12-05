# schedule/session-feedback Specification

## Purpose

Defines the feedback a person leaves on a session: what is stored, who may read and change it, and which rules the database enforces. The code gate and the time window are client-side conveniences described in the attendee schedule spec.

## Requirements

### Requirement: Feedback joins one person to one session of one event
The system SHALL store at most one feedback row per person and session, carrying the organisation and event of that session, with a rating from 1 to 5 and an optional comment, and SHALL refuse a row whose session belongs to another event.

#### Scenario: Leave feedback
- **WHEN** an attendee submits a rating and a comment for a published session of an event they belong to
- **THEN** one feedback row exists for that person and session

#### Scenario: Comment is optional
- **WHEN** an attendee submits a rating with no comment
- **THEN** the row is stored with no comment

#### Scenario: Rating out of range
- **WHEN** a rating below 1 or above 5 is submitted
- **THEN** the database refuses it

#### Scenario: Comment too long or blank
- **WHEN** a comment is longer than the limit, or non-empty but only whitespace
- **THEN** the database refuses it

#### Scenario: Session of another event
- **WHEN** a feedback row names a session of a different event than the one it carries
- **THEN** the database refuses it

### Requirement: Submitting again replaces the earlier feedback
The system SHALL treat a second submission for the same person and session as a change to the existing row, so sending the same write twice, or changing one's mind, leaves one row.

#### Scenario: Same write twice
- **WHEN** the same submission is sent twice
- **THEN** there is one row and neither request fails

#### Scenario: Edit
- **WHEN** a person submits a new rating for a session they already rated
- **THEN** the row shows the new rating and `updated_at` moves forward

### Requirement: Timestamps record when feedback was given and received
The system SHALL store `submitted_at` as sent by the device, `created_at` as the server time of the first receipt, and `updated_at` as the server time of the latest change, and SHALL NOT let a client choose or change `created_at`.

#### Scenario: Server sets created_at
- **WHEN** a client sends a value for `created_at`
- **THEN** the stored value is the server time of receipt

#### Scenario: Edit keeps created_at
- **WHEN** a person changes their feedback later
- **THEN** `created_at` is unchanged and `submitted_at` and `updated_at` reflect the change

#### Scenario: Offline submission
- **WHEN** feedback queued offline reaches the server hours later
- **THEN** `submitted_at` holds the device's time of submission and `created_at` the time of receipt

### Requirement: Only an attendee of the event may give feedback on a published session
The system SHALL accept feedback only from a person with an attendee membership of the event, only for a published session, and only when the server time is not before the session's start.

#### Scenario: Not a member
- **WHEN** a person who is not a member of the event submits feedback
- **THEN** it is refused

#### Scenario: Draft session
- **WHEN** an attendee submits feedback for an unpublished session
- **THEN** it is refused

#### Scenario: Session not started
- **WHEN** feedback arrives before the session's start time
- **THEN** it is refused

#### Scenario: Late arrival is accepted
- **WHEN** feedback queued offline reaches the server after the window has closed
- **THEN** it is accepted

#### Scenario: Another event or organisation
- **WHEN** a person from another event or organisation submits feedback for this event
- **THEN** it is refused

#### Scenario: Anonymous
- **WHEN** a caller without a session submits or reads feedback
- **THEN** it is refused

#### Scenario: Cannot act for someone else
- **WHEN** a person submits or changes feedback naming another person
- **THEN** it is refused or affects nothing

### Requirement: Authors read their own feedback; organisers read all of their event's
The system SHALL let a person read their own feedback, SHALL let organisers (owner, editor, viewer, at AAL2) read all feedback of their events including the author, and SHALL let nobody else read any.

#### Scenario: Author
- **WHEN** an attendee lists feedback
- **THEN** they see only rows they wrote

#### Scenario: Another attendee
- **WHEN** an attendee reads feedback written by someone else for the same session
- **THEN** they see nothing of it

#### Scenario: Organiser of the event
- **WHEN** an organiser owner, editor or viewer at AAL2 lists feedback of their event
- **THEN** they see every row of that event with its author

#### Scenario: Organiser without AAL2
- **WHEN** an organiser who has not completed multi-factor sign-in lists feedback
- **THEN** they see none

#### Scenario: Organiser of another event or organisation
- **WHEN** an organiser of a different event or organisation lists feedback
- **THEN** they see none of this event's rows

#### Scenario: Speaker
- **WHEN** a person whose only role in the event is speaker lists feedback
- **THEN** they see only rows they wrote themselves

### Requirement: Only the author changes feedback, and nobody deletes it directly
The system SHALL let only the author change their own row, SHALL provide no direct delete, and SHALL NOT let a change move the row to another person or session.

#### Scenario: Another person's row
- **WHEN** a person, organiser or attendee, tries to change feedback written by someone else
- **THEN** the change affects nothing

#### Scenario: Move
- **WHEN** a change names a different session or person
- **THEN** it is refused

### Requirement: Organisers read a per-session summary
The system SHALL provide organisers of an event with the number of feedback rows and the average rating of each session, computed under the caller's access, and SHALL show nobody else any of it.

#### Scenario: Summary
- **WHEN** an organiser reads the summary of their event
- **THEN** each session with feedback shows its count and average rating

#### Scenario: Attendee
- **WHEN** an attendee reads the summary
- **THEN** it contains no rows for other people's feedback

#### Scenario: Another event
- **WHEN** an organiser of another event reads the summary
- **THEN** none of this event's sessions appear

### Requirement: Feedback follows its session, event and author
The system SHALL delete feedback when its session, event or author's account is deleted, and SHALL keep it, hidden from the screens, while the session is unpublished.

#### Scenario: Session deleted
- **WHEN** an organiser deletes a session
- **THEN** its feedback is deleted

#### Scenario: Account deleted
- **WHEN** a person's account is deleted
- **THEN** all their feedback is deleted

#### Scenario: Unpublished then published again
- **WHEN** a session with feedback is unpublished and published again
- **THEN** the feedback is still there

### Requirement: Feedback errors are reported by label key
The system SHALL report a refused submission or a failed read with a label key, never raw database text.

#### Scenario: Refused submission
- **WHEN** the database refuses a submission
- **THEN** the person is shown the label key `feedback.error.not_sent`
