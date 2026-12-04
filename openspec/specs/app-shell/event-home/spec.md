# app-shell/event-home Specification

## Purpose

Defines the attendee event home: the first screen of an opened event, the in-event navigation that reaches its content areas, and how a person switches to another event, all without hard-coded wording.

## Requirements

### Requirement: Opening an event shows its home
The attendee app SHALL show the event home at `/e/{slug}`, with the event name, an intro line using the label key `home.intro`, and the event's dates in the event's timezone with the zone named, using the label key `home.dates`.

#### Scenario: Home of a live event
- **WHEN** a member opens `/e/{slug}` for a live event
- **THEN** they see the event name, the intro and the dates, with times shown in the event's IANA timezone and the zone labelled

#### Scenario: Reworded intro
- **WHEN** an organiser has overridden `home.intro` for the event
- **THEN** the home shows the override, and another event still shows the default

#### Scenario: Non-member
- **WHEN** a person with no membership of the event opens its `/e/{slug}`
- **THEN** they see the not-found state with the label key `shell.not_found.title` and nothing of the event

#### Scenario: Offline
- **WHEN** the device is offline and the event was opened before
- **THEN** the home loads from the cache without waiting for the network

### Requirement: A side menu carries the navigation
The attendee shell SHALL offer a side menu, opened from a menu button in the header of an open event, listing Home, Info, FAQ and Venues labelled by the keys `nav.home`, `pages.title`, `faq.title` and `venues.title`, and SHALL mark the current area. The menu MUST be closed by default, MUST fit a 360px viewport without horizontal scrolling and MUST only link within the open event.

#### Scenario: Open the menu
- **WHEN** a person taps the menu button
- **THEN** the menu opens with the four areas, the current one marked

#### Scenario: Move between areas
- **WHEN** a person chooses FAQ in the menu
- **THEN** the FAQ for the same event opens at `/e/{slug}/faq`, the menu closes and FAQ is marked current

#### Scenario: Narrow viewport
- **WHEN** the app is opened at 360px wide
- **THEN** the content fits, the menu button is visible, and the open menu has no horizontal scrolling

#### Scenario: Menu button is named
- **WHEN** a screen reader reaches the menu button
- **THEN** it is announced with the label key `nav.menu`

#### Scenario: Deep link
- **WHEN** a signed-in member opens `/e/{slug}/venues` directly
- **THEN** the Venues area opens inside that event's shell with the menu closed

#### Scenario: Unknown area
- **WHEN** a person opens an address under `/e/{slug}/` that matches no area
- **THEN** they are taken to the event home

### Requirement: Menu entries are configured
Each menu entry SHALL be defined by configuration holding a label key, a destination or an action, and an icon name, shown in the configured order. A missing or unknown icon MUST NOT stop the entry from showing.

#### Scenario: Icons and order
- **WHEN** the menu is opened
- **THEN** each entry shows its configured icon and label, in the configured order

#### Scenario: Unknown icon
- **WHEN** an entry names an icon that does not exist
- **THEN** the entry is shown without an icon and nothing fails

#### Scenario: Reworded label
- **WHEN** an organiser has overridden an entry's label key
- **THEN** the menu shows the override for that event only

### Requirement: Switch event and sign out are at the bottom of the menu
The menu SHALL end with "Switch event" (label key `shell.events.switch`) followed by "Sign out" (label key `shell.signout`), and neither SHALL appear elsewhere in the header or a tab bar of an open event.

#### Scenario: Position
- **WHEN** the menu is opened
- **THEN** Switch event and Sign out are the last two entries, in that order, below the content areas

#### Scenario: Switch
- **WHEN** a person chooses Switch event
- **THEN** the menu closes and they see their event list, and when they open event B nothing of A's name, colours, wording or content is visible

#### Scenario: Colours do not leak
- **WHEN** event A has branding and event B has none
- **THEN** B's home uses the neutral theme

#### Scenario: Sign out
- **WHEN** a person chooses Sign out
- **THEN** the session is removed from the device, the local cache is emptied as on any sign-out, and they see the sign-in screen

### Requirement: Home wording comes from label keys
Every heading, label and empty state on the home and in the navigation SHALL be a registered label key with an English default, resolved for the open event, and no attendee-facing text SHALL be written in code.

#### Scenario: Defaults
- **WHEN** an event has no overrides
- **THEN** the home and menu show the English defaults

#### Scenario: Override applies after a refresh
- **WHEN** an organiser overrides `nav.home` and the labels refresh
- **THEN** the menu entry shows the new wording on the next open of the event
