# app-shell/event-content-screens Specification

## Purpose

Defines the attendee screens for an event's published information pages, FAQ and venues: what is shown, how organiser text is rendered safely, and how each screen behaves when empty, not found or offline.

## Requirements

### Requirement: Information pages are listed and readable
The attendee app SHALL list the event's published information pages by title in reading order at `/e/{slug}/pages`, and SHALL show one page, title and Markdown body, at `/e/{slug}/pages/{pageSlug}`.

#### Scenario: List
- **WHEN** a member opens Info from the menu of an event with three published pages
- **THEN** the three titles are listed in the organiser's order and unpublished pages are absent

#### Scenario: Read a page
- **WHEN** a member opens a page
- **THEN** its title and body are shown, the body rendered from the Markdown tree

#### Scenario: Unknown or unpublished page
- **WHEN** a person opens a `pageSlug` that is unknown, unpublished or belongs to another event
- **THEN** they see the label key `pages.not_found` with a link back to the list

#### Scenario: No pages
- **WHEN** an event has no published pages
- **THEN** the list shows the label key `pages.empty_state`

### Requirement: The FAQ shows published groups and entries
The attendee app SHALL show the FAQ at `/e/{slug}/faq` as the event's published groups, in order, each with its published entries in order, each entry expandable to show its Markdown answer. An entry whose group is not published MUST NOT appear.

#### Scenario: Grouped FAQ
- **WHEN** a member opens the FAQ of an event with two published groups
- **THEN** each group shows its title and its published questions, and tapping a question shows its answer

#### Scenario: Unpublished group hides its entries
- **WHEN** an entry is published but its group is not
- **THEN** the entry is not shown

#### Scenario: Group with no published entries
- **WHEN** a published group has no published entries
- **THEN** the group is not shown as an empty heading

#### Scenario: Empty FAQ
- **WHEN** nothing is published
- **THEN** the screen shows the label key `faq.empty_state`

### Requirement: Venues show their address as plain text
The attendee app SHALL show each published venue at `/e/{slug}/venues` with its name, its address as plain text with line breaks kept (under the label key `venues.address_heading`) and its notes rendered from Markdown. Name and address MUST never be interpreted as markup.

#### Scenario: Venue with address and notes
- **WHEN** a member opens Venues and a venue has an address on three lines and notes
- **THEN** the three lines are shown as written and the notes are rendered

#### Scenario: Markup stays literal
- **WHEN** an address is `<b>Floor 2</b>`
- **THEN** those characters are shown as text and no element is created

#### Scenario: Name only
- **WHEN** a venue has no address and no notes
- **THEN** only its name is shown, with no empty address heading

#### Scenario: No venues
- **WHEN** nothing is published
- **THEN** the screen shows the label key `venues.empty_state`

### Requirement: Organiser text is rendered safely
Every screen showing organiser Markdown SHALL render it from the typed tree of `packages/content` with templates, and SHALL NOT use `innerHTML`, a markup string or any bypass of Angular's sanitisation.

#### Scenario: Script in a body
- **WHEN** a page body contains `<script>alert(1)</script>`
- **THEN** it is shown as literal text and nothing runs

#### Scenario: Dangerous link
- **WHEN** a body links to `javascript:alert(1)`
- **THEN** it is shown as text, not as a link

#### Scenario: External links
- **WHEN** a body links to `https://example.org`
- **THEN** the link opens with `noopener noreferrer`

### Requirement: Content is limited to the open event and the person's access
The screens SHALL show content only of the open event, and the data they read MUST be decided by the database: a person who is not a member of the event receives nothing, whatever address they open.

#### Scenario: Another event's content
- **WHEN** a member of event A opens `/e/{slug-of-B}/faq` for an event B they do not belong to
- **THEN** they see the not-found state and none of B's content

#### Scenario: Revoked membership
- **WHEN** a person's membership is removed and they open the event's FAQ
- **THEN** they see the not-found state and the event's stored content is removed from the device

#### Scenario: Draft event
- **WHEN** an attendee opens the FAQ of a draft or archived event
- **THEN** they see the not-found state

### Requirement: Content screens work offline and show freshness
Each content screen SHALL show the stored content immediately when it has some, SHALL show a refresh indicator while a refresh runs, and SHALL offer a refresh button that is refused for the minimum interval after an attempt. When the device is offline and content is stored, the screen SHALL show it with the label key `shell.refresh.offline_stale` when it is stale.

#### Scenario: Stored content offline
- **WHEN** a member who has opened the FAQ online opens it again offline
- **THEN** the FAQ shows from the device and no request is made

#### Scenario: Nothing stored and offline
- **WHEN** a member opens the FAQ offline for the first time
- **THEN** the screen shows the label key `shell.offline.title`

#### Scenario: Refresh too soon
- **WHEN** a person presses refresh within 30 seconds of the last attempt
- **THEN** no request is made and the label key `shell.refresh.try_again_later` is shown

#### Scenario: Unpublished content disappears on refresh
- **WHEN** an organiser unpublishes a venue and the content refreshes
- **THEN** the venue is no longer shown or stored
