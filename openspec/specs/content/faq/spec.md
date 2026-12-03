# faq Specification

## Purpose

Defines the per-event FAQ: organiser-managed groups, the questions and answers inside them, and how publishing, moving and deleting behave across the two levels.

## Requirements

### Requirement: FAQ groups are an organiser-managed list
The system SHALL store FAQ groups per event, each with a title of 1 to 120 characters, and SHALL reject a second group in the same event whose title differs only by letter case or surrounding whitespace. The group list SHALL NOT be a fixed list in code.

#### Scenario: Create a group
- **WHEN** an editor creates a group titled "In-Person"
- **THEN** the group exists in that event, unpublished

#### Scenario: Duplicate title rejected
- **WHEN** a group titled "in-person " (with a trailing space or tab) is created in an event that already has "In-Person"
- **THEN** the database rejects the write with a uniqueness violation

#### Scenario: Same title in another event
- **WHEN** a different event creates a group titled "In-Person"
- **THEN** it succeeds

#### Scenario: Over-long or blank title
- **WHEN** a group title is blank or longer than 120 characters
- **THEN** the database rejects the write

### Requirement: Entries belong to a group of the same event
The system SHALL store each FAQ entry with a group in the same event, a question of 1 to 300 characters and an answer of Markdown text between 1 and 10000 characters, and SHALL reject an entry that references a group of another event.

#### Scenario: Create an entry
- **WHEN** an editor creates an entry in a group of their event
- **THEN** it exists, unpublished

#### Scenario: Group of another event rejected
- **WHEN** an entry is written with a group that belongs to a different event
- **THEN** the database rejects the write with a foreign key violation

#### Scenario: Blank question or answer, over-long text
- **WHEN** a question or answer is blank, a question exceeds 300 characters or an answer exceeds 10000
- **THEN** the database rejects the write

### Requirement: Entries can move between groups of their event
The system SHALL let editors and owners move an entry to another group of the same event and SHALL reject moving it to a group of a different event.

#### Scenario: Move within the event
- **WHEN** an editor changes an entry's group to another group of the same event
- **THEN** the entry belongs to the new group

#### Scenario: Move to another event's group
- **WHEN** an owner of two events moves an entry to a group of the other event
- **THEN** the update is rejected

### Requirement: An entry is visible only when its group is published too
The system SHALL show an FAQ entry to an attendee only when both the entry and its group are published, and SHALL show organisers all entries regardless.

#### Scenario: Published entry in an unpublished group
- **WHEN** an attendee reads the FAQ and an entry is published but its group is not
- **THEN** the entry is not returned

#### Scenario: Publishing the group reveals its published entries
- **WHEN** the group is then published
- **THEN** the attendee receives the published entries of that group and still not its unpublished ones

#### Scenario: Organiser sees everything
- **WHEN** an organiser with AAL2 reads the FAQ
- **THEN** every group and entry is returned, published or not

### Requirement: Deleting a group deletes its entries
The system SHALL delete all entries of a group when the group is deleted.

#### Scenario: Group deleted
- **WHEN** an editor deletes a group that has entries
- **THEN** the group and its entries are gone and other groups are unaffected
