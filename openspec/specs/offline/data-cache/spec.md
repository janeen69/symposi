# offline/data-cache Specification

## Purpose

Defines how the attendee app keeps data on the device, serves it immediately, refreshes it only when it is stale, limits how often it asks the server, and removes it when access ends.

## Requirements

### Requirement: Reads are served from the local cache first
The attendee app SHALL answer a read of a cached table from the device when data for that scope is held, and SHALL report with it whether a network refresh is in progress, when the data was last refreshed, and whether the last refresh failed.

#### Scenario: Fresh data needs no request
- **WHEN** a table's data was refreshed less than its stale time ago and the caller reads it
- **THEN** the cached rows are returned, no network request is made and `refreshing` is false

#### Scenario: Stale data is shown while it refreshes
- **WHEN** a table's data is older than its stale time and the device is online
- **THEN** the cached rows are returned at once with `refreshing` true, a refresh starts, and the rows are replaced when it succeeds

#### Scenario: Nothing cached yet
- **WHEN** a table has no data for the scope
- **THEN** the result is empty with `refreshing` true until the first refresh finishes

#### Scenario: Another event is denied
- **WHEN** a person who is not a member of event B reads event B's tables
- **THEN** the refresh returns no rows, nothing is stored for event B, and event A's data is never returned for event B

### Requirement: Each table declares its own timing
Every cached table SHALL declare a stale time, a minimum refresh interval and whether it offers a manual refresh. A table without a declaration SHALL NOT be cacheable.

#### Scenario: Declared values are used
- **WHEN** two tables declare different stale times
- **THEN** each is judged stale against its own value

### Requirement: Read mode controls cache use
A read SHALL accept a mode of cache-first, network-first or cache-only, and each table SHALL declare a default mode.

#### Scenario: Network-first falls back to the cache
- **WHEN** a network-first read cannot reach the server
- **THEN** the cached rows are returned with an error indication and `refreshing` false

#### Scenario: Cache-only never calls the server
- **WHEN** a cache-only read is made
- **THEN** no network request is made whatever the age of the data

### Requirement: Manual refresh is rate-limited
A manual refresh SHALL be refused, without a request, while less than the table's minimum refresh interval (30 seconds unless the table says otherwise) has passed since the last attempt, whether that attempt succeeded or failed. Concurrent requests for the same table and scope SHALL share one network call.

#### Scenario: Refresh inside the window
- **WHEN** a person presses refresh 10 seconds after the last attempt
- **THEN** no request is made and the result says when a refresh is next allowed, shown with the label key `shell.refresh.try_again_later`

#### Scenario: Failed attempts also count
- **WHEN** a refresh fails and refresh is pressed again before the interval ends
- **THEN** no request is made

#### Scenario: Two components ask at once
- **WHEN** two readers request the same stale table and scope at the same moment
- **THEN** one network request is made and both receive its result

### Requirement: Stale tables refresh on foreground and reconnect
The app SHALL check the tables in use when it returns to the foreground and when the device comes back online, and SHALL refresh only those that are stale and not inside their minimum interval.

#### Scenario: Reconnect
- **WHEN** the device comes back online and a table in use is stale
- **THEN** it is refreshed once

### Requirement: Refresh replaces the scope wholesale
A successful refresh SHALL replace all rows of that table for the scope in one transaction, so rows deleted, unpublished or no longer readable on the server disappear from the device. A failed refresh SHALL leave the existing rows and `lastRefreshedAt` unchanged.

#### Scenario: Row removed on the server
- **WHEN** an organiser deletes a row and the app next refreshes that table
- **THEN** the row is no longer returned

#### Scenario: Failed refresh keeps data
- **WHEN** a refresh request fails
- **THEN** the previous rows are still returned, `lastRefreshedAt` is unchanged, and the failure is reported with the label key `shell.refresh.failed`

### Requirement: Offline reads work from a cold start
With a stored session and a populated cache, the attendee app SHALL show the person's event list and a previously opened event while offline, without a data request, and SHALL show the offline state by label key when nothing is cached.

#### Scenario: Open an event offline
- **WHEN** a signed-in person who opened event A online reopens `/e/{slug}` offline after a cold start
- **THEN** event A's name, theme and label overrides are shown from the cache

#### Scenario: Empty cache offline
- **WHEN** the device is offline and nothing is cached
- **THEN** the offline state is shown with the label key `shell.offline.title` and no request is made

### Requirement: Local data is removed when access ends
The app SHALL delete all cached data on sign-out and when the signed-in user differs from the user who owns the cache, and SHALL delete an event's data when a successful read shows the person can no longer read that event.

#### Scenario: Sign-out
- **WHEN** a person signs out
- **THEN** the local database holds no rows and no metadata

#### Scenario: Shared device
- **WHEN** user B signs in on a device whose cache belongs to user A
- **THEN** A's data is removed before B's first read and is never returned to B

#### Scenario: Revoked membership
- **WHEN** a refresh shows the person can no longer read event A
- **THEN** all of event A's cached data is removed

### Requirement: Storage failures degrade to online reads
If the local database cannot be opened or written, the app SHALL still return data from the network and SHALL NOT fail the read.

#### Scenario: Storage unavailable
- **WHEN** IndexedDB is unavailable and the device is online
- **THEN** reads return network data, and nothing is kept beyond the current page

### Requirement: An event's content is cached per table and refreshed together
The attendee app SHALL cache FAQ groups, FAQ entries, venues and information pages as four registered tables scoped to the event, each declaring its own timing, and SHALL refresh the four together when the person refreshes content or one of them is stale.

#### Scenario: Fresh content needs no request
- **WHEN** all four tables were refreshed less than their stale time ago
- **THEN** a read returns the stored rows and makes no request

#### Scenario: One stale table refreshes the set
- **WHEN** one of the four tables is stale and the device is online
- **THEN** the stored rows are returned at once, the four are refreshed, and each is replaced wholesale for that event

#### Scenario: Unpublished rows leave the device
- **WHEN** a row was unpublished or deleted and the tables refresh
- **THEN** the stored set for the event no longer contains it

#### Scenario: Content of another event is denied
- **WHEN** a person who is not a member of event B reads B's content tables
- **THEN** the refresh returns no rows, nothing is stored for B, and A's rows are never returned for B

#### Scenario: Content is removed with the event
- **WHEN** a refresh of the person's event list no longer contains an event
- **THEN** that event's stored content is removed with its other event-scoped data
