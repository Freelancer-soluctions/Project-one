# Tasks

## 1. Dependency & export service

- [x] 1.1 Install `ical-generator` and `@touch4it/ical-timezones` in `apps/server`
- [x] 1.2 Create `src/modules/events/exportService.ts` (`generateIcalCalendar`, `exportEventIcal`, `exportEventsIcal`)
- [x] 1.3 Map events to VEVENT (`UID: event-{id}@project-one`, SUMMARY, DESCRIPTION, DTSTART/DTEND from eventDate+start/endTime, LOCATION or meetingUrl for ONLINE, ORGANIZER from speaker, URL `/events/{id}`)
- [x] 1.4 Use `BUSINESS_TIMEZONE` (VTIMEZONE via `@touch4it/ical-timezones` when not UTC; UTC emits `Z` times)
- [x] 1.5 No VALARM emitted

## 2. DAO & validation

- [x] 2.1 `dao.getEventsForExport({ startDate, endDate, eventType, take })` (active events only, ordered by date/time, capped)
- [x] 2.2 `EventsExportSchema` Joi query validation (`startDate`, `endDate >= startDate`, `eventType` max 3)

## 3. Controller & routes

- [x] 3.1 `GET /api/v1/events/:id/ical` — single event export (`canViewEvents`), 404 when missing/soft-deleted
- [x] 3.2 `GET /api/v1/events/export/ical` — filtered list export (`canViewEvents`)
- [x] 3.3 Response headers `Content-Type: text/calendar; charset=utf-8` and `Content-Disposition: attachment; filename="event-{id}.ics"` / `events.ics`
- [x] 3.4 OpenAPI JSDoc for both routes

## 4. Tests

- [x] 4.1 Unit `exportService.unit.test.ts` (VCALENDAR/VEVENT mapping, VTIMEZONE, UTC, escaping, ONLINE location, filters, missing/deleted event)
- [x] 4.2 Unit `events-controller-ical.unit.test.ts` (headers, 200, 404, list filters)
- [x] 4.3 Integration test with real DB (`tests/integration/events/events-ical-export.integration.test.ts`)

## 5. Spec reconciliation

- [x] 5.1 Align spec timezone to `BUSINESS_TIMEZONE` (replaced hardcoded `America/Mexico_City`)
- [x] 5.2 Added IE-06 list endpoint requirement; proposal/design updated to both endpoints + `.ts` paths
- [x] 5.3 `openspec validate add-ical-export --strict`
