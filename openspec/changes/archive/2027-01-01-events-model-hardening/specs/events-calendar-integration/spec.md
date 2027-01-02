# Spec Delta

## Purpose

Define el comportamiento observable de la integración del calendario frontend con el payload real de eventos, incluyendo mapeo de colores y filtros completos, para que la UI refleje correctamente los datos del backend.

## ADDED Requirements

### Requirement: Calendar color mapping uses event type code

The frontend calendar SHALL map event colors using event.eventTypes.code (or description) consistently with the backend payload, falling back to a default color only when the type is unknown.

#### Scenario: Known type gets colored bullet (RN-CAL-001)

- **WHEN** an event has eventTypes.code matching a known type (e.g. CONF)
- **THEN** the calendar renders the event with the configured color for that code
- Test: Unit, UI

#### Scenario: Unknown type uses default color (RN-CAL-002)

- **WHEN** an event has an eventTypes value not in the color map
- **THEN** the calendar renders the event with the default gray color
- Test: Unit, UI

### Requirement: Client sends all supported filters

The client events API SHALL send all filters supported by the backend (search, type, dateFrom, dateTo, speaker, status, modality, page, limit) and the Events page SHALL expose controls for them.

#### Scenario: Filter by modality from UI (RN-CAL-003)

- **WHEN** a user selects a modality filter in the Events page
- **THEN** the request includes modality and the list updates accordingly
- Test: UI, Integration

### Requirement: AttendButton integration

The Events page SHALL render AttendButton for each event, allowing register/cancel/waitlist actions according to the current user's attendee status.

#### Scenario: User can register from list (RN-CAL-004)

- **WHEN** a logged-in user clicks Attend on an event they are not registered for
- **THEN** the registration is created and the button reflects CONFIRMED or WAITLIST
- Test: UI, Integration

### Requirement: Date normalization for grouping

The frontend SHALL normalize eventDate to yyyy-MM-dd for grouping in calendar and list views, avoiding fragmentation from time components.

#### Scenario: Events on same day grouped (RN-CAL-005)

- **WHEN** two events share the same calendar day
- **THEN** they are grouped under the same day key
- Test: Unit

### Requirement: Show capacity and status in UI

The Events page and EventList SHALL display available capacity and attendee status for each event.

#### Scenario: Capacity displayed (RN-CAL-006)

- **WHEN** an event is rendered in EventList
- **THEN** available capacity (capacity - attendeeCount, or "unlimited" if 0) and the user's attendee status are shown
- Test: UI

## NFR

- a11y: calendar and filters SHALL be keyboard navigable and have ARIA labels.
- i18n: modalities and status labels SHALL use i18n keys.
- Test: Unit (a11y checks via RTL).
