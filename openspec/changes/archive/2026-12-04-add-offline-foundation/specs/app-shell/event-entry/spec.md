# Spec Delta

## ADDED Requirements

### Requirement: Event list and event open from the cache
The attendee app SHALL load the person's event list and the opened event through the local cache, so a person who has used the app online sees them offline and without waiting for the network on later visits.

#### Scenario: Event list offline
- **WHEN** a signed-in person with a populated cache opens the app offline
- **THEN** their events are listed from the cache, with the label key `shell.refresh.offline_stale` shown when the stored list is stale

#### Scenario: Nothing stored and offline
- **WHEN** a signed-in person with nothing stored opens the app offline
- **THEN** the offline state is shown with the label key `shell.offline.title`

#### Scenario: Event list refreshes in place
- **WHEN** the cached list is stale and the device is online
- **THEN** the list is shown immediately, a refresh indicator is visible, and the list updates when the refresh finishes
