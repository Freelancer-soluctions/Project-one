# Spec Delta

## Purpose

Define el comportamiento observable del módulo de gestión de eventos (CRUD, soft-delete/restore, filtros combinados, paginación, tipos y validación de modalidad) para que el frontend y los tests puedan depender de un contrato estable.

## ADDED Requirements

### Requirement: Create event validates modality-dependent fields

The system SHALL validate that an event's required fields depend on its modality: ONLINE requires meetingUrl, IN_PERSON requires location, HYBRID requires both.

#### Scenario: ONLINE event missing meetingUrl is rejected (RN-EVT-001)

- **WHEN** a client submits a create event request with modality ONLINE and no meetingUrl
- **THEN** the system returns 400 with a validation error and does not persist the event
- Test: Unit, Integration

#### Scenario: IN_PERSON event missing location is rejected (RN-EVT-002)

- **WHEN** a client submits a create event request with modality IN_PERSON and no location
- **THEN** the system returns 400 with a validation error and does not persist the event
- Test: Unit, Integration

#### Scenario: HYBRID event with all required fields succeeds (RN-EVT-001b)

- **WHEN** a client submits a create event request with modality HYBRID, meetingUrl and location
- **THEN** the event is persisted successfully
- Test: Unit, Integration

### Requirement: Soft-delete and restore event

The system SHALL soft-delete an event by setting deletedAt/deletedBy and SHALL allow restore by an admin when deletedAt is not null. A delete request on an already deleted event SHALL be rejected. Register SHALL be blocked on deleted/cancelled events.

#### Scenario: Soft delete sets audit fields (RN-EVT-003)

- **WHEN** an admin deletes an existing active event
- **THEN** the event's deletedAt and deletedBy are set and the event is excluded from default listings
- Test: Integration

#### Scenario: Restore clears audit fields (RN-EVT-004)

- **WHEN** an admin restores a soft-deleted event via POST /:id/restore
- **THEN** deletedAt and deletedBy become null and the event reappears in default listings
- Test: Integration

#### Scenario: Double delete is rejected (RN-EVT-005)

- **WHEN** a delete is requested on an already soft-deleted event
- **THEN** the system returns 409 and does not send a second success response
- Test: Integration

#### Scenario: Register on deleted event is blocked (RN-EVT-006)

- **WHEN** a user registers to a soft-deleted event
- **THEN** the system returns 400/404 and no attendee record is created
- Test: Integration

### Requirement: Combined filters and pagination

The system SHALL support filtering events by search text, event type, date range, speaker, status (upcoming/past), modality and soft-delete visibility, with pagination bounded by MAX_PAGE_SIZE.

#### Scenario: Filter by modality and status (RN-EVT-007)

- **WHEN** a client requests events with modality=ONLINE and status=upcoming
- **THEN** only future online events are returned within the requested page
- Test: Integration

#### Scenario: Pagination cap enforced (RN-EVT-008)

- **WHEN** a client requests a page size greater than MAX_PAGE_SIZE
- **THEN** the system clamps the page size to MAX_PAGE_SIZE
- Test: Unit, Integration

### Requirement: speaker optional consistency

The system SHALL treat speaker as optional in both client and server validation, accepting null or omitted values. speaker SHALL accept up to 50 characters.

#### Scenario: Create event without speaker succeeds (RN-EVT-009)

- **WHEN** a client creates an event without speaker
- **THEN** the event is persisted with speaker null
- Test: Unit, Integration

#### Scenario: speaker over 50 chars is rejected (RN-EVT-009b)

- **WHEN** a client creates an event with speaker longer than 50 chars
- **THEN** the system returns 400 validation error
- Test: Unit, Integration

### Requirement: Event type persists on PATCH

The system SHALL persist changes to eventTypeId when provided in a PATCH request.

#### Scenario: PATCH event type succeeds (RN-EVT-010)

- **WHEN** a client PATCHes an event with a new eventTypeId
- **THEN** the persisted event reflects the new type
- Test: Integration

### Requirement: Audit fields include updatedBy

The system SHALL set updatedBy and updatedOn on event update, referencing the authenticated user.

#### Scenario: Update sets updatedBy (RN-EVT-011)

- **WHEN** an admin updates an event
- **THEN** updatedBy equals the admin's userId and updatedOn is set
- Test: Integration

### Requirement: Restore via dedicated endpoint

The system SHALL expose POST /:id/restore (protected by canDeleteEvents) to restore soft-deleted events; restore via PATCH deletedAt=null SHALL be deprecated but kept for compatibility.

#### Scenario: Restore via POST succeeds (RN-EVT-012)

- **WHEN** an admin calls POST /:id/restore on a soft-deleted event
- **THEN** deletedAt/deletedBy become null and the event is listed again
- Test: Integration

### Requirement: Capacity edit validation

The system SHALL reject capacity updates below current attendeeCount (400) and SHALL promote waitlisted attendees FIFO when capacity increases.

#### Scenario: Capacity below attendeeCount rejected (RN-EVT-013)

- **WHEN** an admin sets capacity below attendeeCount
- **THEN** the system returns 400 and no change is persisted
- Test: Integration

### Requirement: Field length limits

The system SHALL enforce speaker up to 50 chars and title up to 100 chars in schema and validation.

#### Scenario: Title over 100 chars rejected (RN-EVT-014)

- **WHEN** a client creates an event with title longer than 100 chars
- **THEN** the system returns 400 validation error
- Test: Unit, Integration

### Requirement: Timezone-based status filter

The system SHALL compute upcoming/past using BUSINESS_TIMEZONE (default UTC) for eventDate + startTime.

#### Scenario: Upcoming filter uses timezone (RN-EVT-015)

- **WHEN** a client filters upcoming events near midnight
- **THEN** classification follows BUSINESS_TIMEZONE, not server UTC
- Test: Integration

## NFR

- Security: endpoints SHALL require verifyToken and RBAC permissions (canCreate/View/Edit/DeleteEvents).
- i18n: client labels SHALL use the project's i18n keys.
- Timezone: upcoming/past SHALL use BUSINESS_TIMEZONE (default UTC).
