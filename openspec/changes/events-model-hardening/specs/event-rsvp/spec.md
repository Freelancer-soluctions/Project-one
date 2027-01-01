# Spec Delta

## Purpose

Define el comportamiento observable del subsistema RSVP de eventos (registro, cancelación, promoción de lista de espera, capacidad con lock optimista y auditoría de transiciones) para garantizar consistencia bajo concurrencia.

## ADDED Requirements

### Requirement: Register attendee allows same-day events

The system SHALL allow registration to an event when the event's start datetime is in the future relative to now (in BUSINESS_TIMEZONE), including events scheduled later the same day.

#### Scenario: Register to same-day future event succeeds (RN-RSVP-001)

- **WHEN** a user registers to an event whose start datetime is later today
- **THEN** the registration is created with status CONFIRMED or WAITLIST according to capacity
- Test: Integration

#### Scenario: Register to past event is rejected (RN-RSVP-002)

- **WHEN** a user registers to an event whose start datetime has already passed
- **THEN** the system returns 400 and no attendee record is created
- Test: Integration

### Requirement: Capacity and waitlist promotion

The system SHALL enforce capacity with an optimistic lock: when capacity is 0 the event is unlimited; otherwise registrations beyond capacity SHALL be placed on WAITLIST. On cancellation, the first waitlisted attendee (FIFO by createdAt) SHALL be promoted to CONFIRMED and attendeeCount decremented/incremented accordingly. On capacity increase in edit, promote waitlist FIFO.

#### Scenario: Last seat goes to waitlist (RN-RSVP-003)

- **WHEN** two concurrent registrations race for the last available seat
- **THEN** exactly one succeeds as CONFIRMED and the other is WAITLISTED
- Test: Integration

#### Scenario: Cancel promotes waitlisted attendee (RN-RSVP-004)

- **WHEN** a confirmed attendee cancels and a waitlisted attendee exists
- **THEN** the waitlisted attendee is promoted to CONFIRMED and counts are updated
- Test: Integration

#### Scenario: Capacity increase promotes waitlist (RN-RSVP-004b)

- **WHEN** an admin increases capacity and waitlisted attendees exist
- **THEN** waitlisted attendees are promoted FIFO until capacity or waitlist exhausted
- Test: Integration

### Requirement: Idempotent registration

The system SHALL make registration idempotent per (eventId, userId): a second registration by the same user SHALL return the existing attendee record without creating a duplicate.

#### Scenario: Duplicate registration returns existing (RN-RSVP-005)

- **WHEN** a user registers twice to the same event
- **THEN** the second call returns the existing attendee and no duplicate row is created
- Test: Integration

### Requirement: Audit log of status transitions

The system SHALL record every status transition in registration_log with previousStatus, newStatus, changedBy and createdOn. changedBy SHALL reference a valid user when provided; null SHALL be accepted.

#### Scenario: Transition is audited (RN-RSVP-006)

- **WHEN** an attendee status changes
- **THEN** a registration_log row is created with previous and new status
- Test: Integration

#### Scenario: changedBy null accepted (RN-RSVP-006b)

- **WHEN** a registration_log entry is created with changedBy null
- **THEN** the insert succeeds
- Test: Integration

### Requirement: changedBy foreign key

The registration_log.changedBy column SHALL be a foreign key to users.id (nullable) to preserve referential integrity.

#### Scenario: Invalid changedBy rejected (RN-RSVP-007)

- **WHEN** a registration_log entry is created with a changedBy that does not exist in users
- **THEN** the database rejects the insert
- Test: Integration

### Requirement: Authorization of RSVP

A USER SHALL only register/cancel for themselves unless they have canManageAttendees. Admin-on-behalf registration is out of scope for this change.

#### Scenario: User cannot register for another user (RN-RSVP-008)

- **WHEN** a non-admin user attempts to register another userId
- **THEN** the system returns 403
- Test: Integration

### Requirement: Register blocked on deleted/cancelled events

The system SHALL block registration to soft-deleted or cancelled events.

#### Scenario: Register on deleted event rejected (RN-RSVP-009)

- **WHEN** a user registers to a soft-deleted event
- **THEN** the system returns 400/404 and no attendee record is created
- Test: Integration

## NFR

- Concurrency: registration SHALL use a transaction with optimistic lock on attendeeCount.
- Security: endpoints SHALL require verifyToken and RBAC (canRegisterForEvent, canCancelRegistration, canViewAttendees, canManageAttendees).
- Timezone: start datetime comparison SHALL use BUSINESS_TIMEZONE.
