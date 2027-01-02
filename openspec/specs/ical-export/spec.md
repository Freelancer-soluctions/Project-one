# ical-export Specification

## Purpose

TBD - created by archiving change add-ical-export. Update Purpose after archive.

## Requirements

### Requirement: IE-01 — Single Event iCal Endpoint

The system SHALL expose `GET /api/v1/events/:id/ical` that returns an RFC 5545 compliant .ics file for a single event.

#### Scenario: IE-01a — Successful single event export

WHEN an authenticated user with `canViewEvents` sends `GET /api/v1/events/123/ical`
THEN the system returns `200 OK`
AND `Content-Type: text/calendar; charset=utf-8`
AND `Content-Disposition: attachment; filename="event-123.ics"`
AND the body is a valid iCalendar file with one VEVENT

#### Scenario: IE-01b — Event not found

WHEN GET /api/v1/events/999/ical is sent for a non-existent event
THEN the system returns `404 Not Found`

#### Scenario: IE-01c — Unauthenticated

WHEN a request without token is sent
THEN the system returns `401 Unauthorized`

#### Scenario: IE-01d — Unauthorized role

WHEN a user without `canViewEvents` sends the request
THEN the system returns `403 Forbidden`

### Requirement: IE-02 — RFC 5545 Compliant Output

The .ics output SHALL use `ical-generator` library with a VTIMEZONE block for BUSINESS_TIMEZONE when it is not UTC.

#### Scenario: IE-02a — VCALENDAR structure

WHEN the .ics is generated
THEN output contains `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//Project One//Events//ES`, `END:VCALENDAR`

#### Scenario: IE-02b — VTIMEZONE block

WHEN the .ics is generated
THEN output contains `BEGIN:VTIMEZONE` and `TZID:BUSINESS_TIMEZONE` (omitted for UTC, where DTSTART/DTEND are emitted in UTC with `Z`)

#### Scenario: IE-02c — VEVENT mapping

WHEN a VEVENT is generated for an event
THEN

- `UID` = `event-{id}@project-one`
- `SUMMARY` = event.title
- `DESCRIPTION` = event.description
- `DTSTART;TZID=BUSINESS_TIMEZONE` = eventDate (date) + startTime (HH:mm)
- `DTEND;TZID=BUSINESS_TIMEZONE` = eventDate (date) + endTime (HH:mm)
- `DTSTAMP` = current UTC timestamp
- `ORGANIZER;CN=Speaker Name` = event.speaker (if present)
- `URL` = `/events/{id}` (relative app URL)

#### Scenario: IE-02d — Special characters escaped

WHEN event.title or event.description contains commas, semicolons, backslashes, or newlines
THEN they are escaped per RFC 5545 text value encoding rules

### Requirement: IE-03 — Data Composition (date + time → datetime)

The system SHALL compose DTSTART/DTEND from the separate eventDate, startTime, and endTime fields.

#### Scenario: IE-03a — Composition logic

GIVEN eventDate = 2025-06-11T00:00:00.000Z and startTime = 09:00:00
WHEN composing DTSTART
THEN result = 20250611T090000 with TZID=BUSINESS_TIMEZONE
BECAUSE eventDate stores the date at midnight UTC and startTime is wall-clock time in BUSINESS_TIMEZONE

### Requirement: IE-04 — No VALARM

The generated .ics SHALL NOT include VALARM components.

#### Scenario: IE-04a — No alarm

WHEN inspecting the generated VEVENT
THEN no `BEGIN:VALARM` block is present

### Requirement: IE-05 — Export Service

The system SHALL create `src/modules/events/exportService.ts` for iCal generation.

#### Scenario: IE-05a — generateIcalCalendar(events, timezone) function

WHEN exportService.generateIcalCalendar([event], timezone) is called with an event array and IANA timezone
THEN it returns a valid iCalendar string with one VEVENT entry

### Requirement: IE-06 — List iCal Export Endpoint

The system SHALL expose `GET /api/v1/events/export/ical` returning an RFC 5545 `.ics` file with active (non soft-deleted) events, with optional `startDate`, `endDate` (ISO dates, `endDate >= startDate`) and `eventType` (type code) query filters.

#### Scenario: IE-06a — Export filtered list

- **Note:** `endDate` is inclusive to the end of that UTC day (`23:59:59.999Z`), matching `getAllEvents` `dateTo` semantics.

WHEN an authenticated user with `canViewEvents` calls `GET /api/v1/events/export/ical?startDate=2025-01-01&endDate=2025-12-31&eventType=C01`
THEN the system returns `200 OK`, `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="events.ics"`
AND the calendar contains one VEVENT per matching active event

#### Scenario: IE-06b — Invalid filters

WHEN `endDate` is earlier than `startDate` or the query contains unknown fields
THEN the system returns `400 Bad Request`

#### Scenario: IE-06c — Soft-deleted events excluded

WHEN an event is soft-deleted
THEN it is not included in the exported calendar
