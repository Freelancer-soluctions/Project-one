# Spec Delta

## Purpose

Define el comportamiento observable del módulo de gestión de eventos (CRUD, soft-delete/restore, filtros combinados, paginación, tipos y validación de modalidad) para que el frontend y los tests puedan depender de un contrato estable.

## ADDED Requirements

### Requirement: Create event validates modality-dependent fields

The system SHALL validate that an event's required fields depend on its modality: ONLINE requires meetingUrl, IN_PERSON requires location, HYBRID requires both.

#### Scenario: ONLINE event missing meetingUrl is rejected (RN-EVT-001)

- **WHEN** a client submits a create event request with modality ONLINE and no meetingUrl
- **THEN** the system returns 400 with a validation error and does not persist the event

#### Scenario: IN_PERSON event missing location is rejected (RN-EVT-002)

- **WHEN** a client submits a create event request with modality IN_PERSON and no location
- **THEN** the system returns 400 with a validation error and does not persist the event

### Requirement: Soft-delete and restore event

The system SHALL soft-delete an event by setting deletedAt/deletedBy and SHALL allow restore by an admin when deletedAt is not null. A delete request on an already deleted event SHALL be rejected.

#### Scenario: Soft delete sets audit fields (RN-EVT-003)

- **WHEN** an admin deletes an existing active event
- **THEN** the event's deletedAt and deletedBy are set and the event is excluded from default listings

#### Scenario: Restore clears audit fields (RN-EVT-004)

- **WHEN** an admin restores a soft-deleted event
- **THEN** deletedAt and deletedBy become null and the event reappears in default listings

#### Scenario: Double delete is rejected (RN-EVT-005)

- **WHEN** a delete is requested on an already soft-deleted event
- **THEN** the system returns 409 and does not send a second success response

### Requirement: Combined filters and pagination

The system SHALL support filtering events by search text, event type, date range, speaker, status (upcoming/past), modality and soft-delete visibility, with pagination bounded by MAX_PAGE_SIZE.

#### Scenario: Filter by modality and status (RN-EVT-006)

- **WHEN** a client requests events with modality=ONLINE and status=upcoming
- **THEN** only future online events are returned within the requested page

#### Scenario: Pagination cap enforced (RN-EVT-007)

- **WHEN** a client requests a page size greater than MAX_PAGE_SIZE
- **THEN** the system clamps the page size to MAX_PAGE_SIZE

### Requirement: speaker optional consistency

The system SHALL treat speaker as optional in both client and server validation, accepting null or omitted values.

#### Scenario: Create event without speaker succeeds (RN-EVT-008)

- **WHEN** a client creates an event without speaker
- **THEN** the event is persisted with speaker null

## NFR

- Security: endpoints SHALL require verifyToken and RBAC permissions (canCreate/View/Edit/DeleteEvents).
- i18n: client labels SHALL use the project's i18n keys.
