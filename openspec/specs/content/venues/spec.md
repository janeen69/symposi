# venues Specification

## Purpose

Defines per-event venues: a named place with an optional address and Markdown notes that attendees can read once published.

## Requirements

### Requirement: Venues have a name, an optional address and optional notes
The system SHALL store each venue with a name of 1 to 120 characters, an optional plain-text address of at most 500 characters and optional Markdown notes of at most 10000 characters, and SHALL reject a second venue in the same event whose name differs only by letter case or surrounding whitespace.

#### Scenario: Name only
- **WHEN** an editor creates a venue with just a name
- **THEN** it exists, unpublished, with no address or notes

#### Scenario: Duplicate name rejected
- **WHEN** a venue named "main hall " is created in an event that already has "Main Hall"
- **THEN** the database rejects the write with a uniqueness violation

#### Scenario: Same name in another event
- **WHEN** a different event creates a venue named "Main Hall"
- **THEN** it succeeds

#### Scenario: Limits
- **WHEN** a venue name is blank or over 120 characters, an address is over 500, or notes are over 10000
- **THEN** the database rejects the write

### Requirement: Name and address are plain text
The system SHALL store a venue's name and address exactly as typed and SHALL treat them as plain text everywhere, preserving line breaks in the address and never interpreting markup.

#### Scenario: Markup stays literal
- **WHEN** an address contains `<b>Floor 2</b>`
- **THEN** the stored and returned address contains those characters unchanged, for the app to display as text

#### Scenario: Line breaks kept
- **WHEN** an address is saved on three lines
- **THEN** it is returned with the three lines
