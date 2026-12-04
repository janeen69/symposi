# manage/content-editing Specification

## Purpose

Defines how organisers write and publish an event's information pages, FAQ and venues in the manage app, the menu that reaches those screens, and what viewers and other roles can and cannot do there.

## Requirements

### Requirement: An in-event menu reaches the content screens
The manage shell SHALL show, inside an open event, a menu of entries drawn from configuration (a label key, a destination and an icon each): Overview, Information pages, FAQ, Venues and Wording, followed by "Your events" and "Sign out". The current area SHALL be marked.

#### Scenario: Menu entries
- **WHEN** an organiser opens an event at 1024px or wider
- **THEN** the side menu lists the five areas in order, each with its icon, then "Your events" and "Sign out"

#### Scenario: Narrow viewport
- **WHEN** the manage app is opened below 1024px
- **THEN** the same entries are behind the menu toggle and the menu closes when one is chosen

#### Scenario: Deep link
- **WHEN** an organiser with AAL2 opens `/e/{slug}/faq` directly
- **THEN** the FAQ editor opens inside that event's shell

#### Scenario: Another organisation's event
- **WHEN** an organiser opens an area of an event they do not manage
- **THEN** they see the not-found state with the label key `shell.not_found.title` and nothing of the event

### Requirement: Information pages can be managed
The manage app SHALL let organiser editors and owners create, edit, publish, unpublish, reorder and delete information pages, entering a title, a slug and a Markdown body with a preview, and SHALL show a created page as unpublished.

#### Scenario: Create and publish
- **WHEN** an editor creates a page with a title, slug and body and then publishes it
- **THEN** it appears in the list as published and attendees of the event can read it

#### Scenario: Preview is safe
- **WHEN** the body contains `<script>alert(1)</script>` or a `javascript:` link
- **THEN** the preview shows it as literal text and nothing runs

#### Scenario: Invalid input is stopped before a request
- **WHEN** the slug is `About Us`, the title is blank or the body is over its limit
- **THEN** the form shows the matching label key (`content.error.bad_slug`, `content.error.empty`, `content.error.too_long`) and no request is made

#### Scenario: Duplicate slug
- **WHEN** an editor saves a page whose slug another page of the event already uses
- **THEN** they see the label key `content.error.duplicate` and the page is not saved

#### Scenario: Rename a slug
- **WHEN** an editor changes a page's slug to an unused one
- **THEN** the list shows the new slug

#### Scenario: Reorder
- **WHEN** an editor moves a page up or down
- **THEN** the new order is saved and shown, and attendees see the pages in that order

#### Scenario: Delete needs confirmation
- **WHEN** an editor chooses delete and then cancels
- **THEN** the page remains; if they confirm, it is removed

### Requirement: The FAQ can be managed as groups and entries
The manage app SHALL let editors and owners create, edit, publish, unpublish, reorder and delete FAQ groups and, inside them, entries (a question and a Markdown answer), and move an entry to another group of the same event. Deleting a group SHALL ask for confirmation and say that its entries are deleted too.

#### Scenario: Create a group and an entry
- **WHEN** an editor creates a group "In-Person" and an entry inside it
- **THEN** both exist unpublished, and the entry shows under the group

#### Scenario: Entry in an unpublished group
- **WHEN** an entry is published but its group is not
- **THEN** the editor sees a notice, with the label key `faq.manage.group_hidden`, that attendees will not see it

#### Scenario: Move an entry
- **WHEN** an editor moves an entry to another group of the same event
- **THEN** it appears under the new group

#### Scenario: Duplicate group title
- **WHEN** an editor creates a group whose title differs from another only by case or spacing
- **THEN** they see the label key `content.error.duplicate`

#### Scenario: Delete a group
- **WHEN** an editor confirms deleting a group with entries
- **THEN** the group and its entries are gone and other groups are unchanged

### Requirement: Venues can be managed
The manage app SHALL let editors and owners create, edit, publish, unpublish, reorder and delete venues, with a name, an optional plain-text address and optional Markdown notes. Name and address SHALL be shown as typed, never as markup.

#### Scenario: Name only
- **WHEN** an editor creates a venue with only a name
- **THEN** it exists unpublished with no address or notes

#### Scenario: Address is literal text
- **WHEN** the address is `<b>Floor 2</b>` over two lines
- **THEN** the list and form show those characters and both lines, and no element is created

#### Scenario: Duplicate name
- **WHEN** a venue is saved with a name that differs from another only by case or spacing
- **THEN** the editor sees the label key `content.error.duplicate`

### Requirement: Viewers and other roles are read-only
The content screens SHALL show every row, published or not, to organisers with AAL2, and SHALL show create, edit, publish, reorder and delete controls only to editors and owners. A write attempted by anyone else MUST be refused by the database, and the app SHALL show the label key `content.error.not_allowed`.

#### Scenario: Viewer
- **WHEN** an `organiser_viewer` opens the FAQ
- **THEN** all groups and entries are listed, with the notice `shell.manage.read_only` and no edit controls

#### Scenario: Altered client
- **WHEN** a viewer's client is altered to send an update
- **THEN** the database refuses it and nothing changes

#### Scenario: Attendee or sponsor staff
- **WHEN** a person who holds only attendee, speaker or sponsor roles opens an editor address
- **THEN** they see the label key `shell.manage.no_access` and no content

#### Scenario: Organiser of another event
- **WHEN** an organiser of event A sends a write for a row of event B
- **THEN** it is refused and event B's rows are unchanged

#### Scenario: AAL1 session
- **WHEN** an organiser's session is not AAL2
- **THEN** the editors are not reachable and the database refuses any write

### Requirement: Saving shows its result and never loses typing
Each editor SHALL disable its save control while a request runs, SHALL show a failed save by label key while keeping what was typed, and SHALL show the saved row when it succeeds. The manage app is online-only, so with no connection it SHALL say so with the label key `shell.offline.title`.

#### Scenario: Failed save
- **WHEN** a save fails because the network drops
- **THEN** the typed text remains, the label key `content.error.generic` is shown, and saving can be retried

#### Scenario: Double submit
- **WHEN** the save control is pressed twice quickly
- **THEN** one request is made

#### Scenario: Wording
- **WHEN** an organiser opens any editor
- **THEN** every heading, button and message is a registered label key with an English default
