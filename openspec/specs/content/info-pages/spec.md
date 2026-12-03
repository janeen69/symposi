# info-pages Specification

## Purpose

Defines per-event information pages such as About or Wi-Fi: a titled page with a stable slug and a Markdown body that attendees can read once published.

## Requirements

### Requirement: Pages have a unique slug, a title and a body
The system SHALL store each information page with a slug, a title of 1 to 160 characters and a Markdown body of 1 to 20000 characters, and SHALL reject a second page in the same event with the same slug.

#### Scenario: Create a page
- **WHEN** an editor creates a page with slug `about`, a title and a body
- **THEN** it exists, unpublished

#### Scenario: Duplicate slug rejected
- **WHEN** a second page with slug `about` is created in the same event
- **THEN** the database rejects the write with a uniqueness violation

#### Scenario: Same slug in another event
- **WHEN** a different event creates a page with slug `about`
- **THEN** it succeeds

#### Scenario: Blank title or body, over-long text
- **WHEN** a title or body is blank, a title exceeds 160 characters or a body exceeds 20000
- **THEN** the database rejects the write

### Requirement: Slugs are lower-case words joined by single hyphens
The system SHALL accept only slugs made of lower-case letters and digits in groups joined by single hyphens, up to 60 characters, and SHALL allow an editor to change a page's slug.

#### Scenario: Valid slugs
- **WHEN** a slug such as `about`, `wi-fi` or `day-2-info` is saved
- **THEN** it is accepted

#### Scenario: Invalid slugs
- **WHEN** a slug such as `About Us`, `-about`, `about-`, `a--b`, `about_us` or an empty or 61-character value is saved
- **THEN** the database rejects the write

#### Scenario: Rename
- **WHEN** an editor changes a page's slug to an unused one
- **THEN** the page is reachable by the new slug and the old slug is free
