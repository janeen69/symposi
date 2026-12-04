# offline/outbox Specification

## Purpose

Defines the attendee app's durable, ordered queue of writes made offline, and how it is sent, retried and cleared.

## Requirements

### Requirement: Writes are queued on the device first
The outbox SHALL record each write on the device before any request is made, SHALL give it a device-generated identifier, and SHALL keep it across reloads and restarts until the server has accepted it.

#### Scenario: Offline write
- **WHEN** an attendee bookmarks a session while offline
- **THEN** the write is stored in the outbox and the screen shows the bookmark at once

#### Scenario: Reload
- **WHEN** the app is closed and reopened with writes still queued
- **THEN** the queued writes are still there and are sent when a connection and session allow

### Requirement: Writes are sent in order
The outbox SHALL send one person's queued writes one at a time in the order they were made, and SHALL not send a later write before an earlier one has been accepted or dropped.

#### Scenario: Order kept
- **WHEN** a person adds then removes then adds a bookmark offline and reconnects
- **THEN** the server receives the writes in that order

#### Scenario: Stops on a temporary failure
- **WHEN** a write fails because the network or server is unavailable
- **THEN** it stays queued, later writes wait, and sending is tried again later

### Requirement: Replay triggers
The outbox SHALL try to send when a write is queued, when the device comes back online, and when the app returns to the foreground, and SHALL not send without a valid session or while offline.

#### Scenario: Reconnect
- **WHEN** the device comes back online with writes queued
- **THEN** the queue is sent

#### Scenario: Expired session
- **WHEN** the session has expired
- **THEN** nothing is sent and the writes stay queued

### Requirement: Repeated writes are idempotent and may be merged
The outbox SHALL send writes the server treats as idempotent, and MAY replace an earlier queued write for the same thing by a later one, so the queue never grows without bound for repeated taps.

#### Scenario: Tapping repeatedly
- **WHEN** a person toggles one bookmark ten times offline
- **THEN** at most one write for that bookmark remains queued and the final state is what the server receives

### Requirement: A refused write is dropped and reported
The outbox SHALL drop a write that the server refuses permanently, SHALL keep sending later writes, and SHALL tell the screen so the cached rows are brought back in line with the server.

#### Scenario: Session was unpublished
- **WHEN** a queued bookmark is refused because the session is no longer visible
- **THEN** the write is dropped, the bookmark disappears from the screen, and later writes still go out

### Requirement: Acknowledged writes update the cache
When the server accepts a write, the outbox SHALL update the cached rows for that event to match, without a separate request, and SHALL remove the write from the queue.

#### Scenario: Accepted
- **WHEN** a queued bookmark is accepted
- **THEN** the cached bookmarks include it and the queue no longer holds it

### Requirement: The queue is cleared with the cache
The outbox SHALL be emptied on sign-out and when a different person signs in, and SHALL drop the queued writes of an event when the person loses access to it.

#### Scenario: Sign-out
- **WHEN** a person signs out with writes still queued
- **THEN** the queue is empty and the next person on the device never has those writes sent

#### Scenario: Access revoked
- **WHEN** a refreshed event list no longer contains an event
- **THEN** the queued writes for that event are removed

### Requirement: Storage failures do not lose the screen's state
If the device cannot store the queue, the outbox SHALL still send the write when online and SHALL keep it in memory for the session otherwise.

#### Scenario: No IndexedDB
- **WHEN** storage is unavailable and the person bookmarks a session online
- **THEN** the bookmark is sent and shown
