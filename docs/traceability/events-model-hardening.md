# RTM — `events-model-hardening`

> Matriz de trazabilidad del change `openspec/changes/events-model-hardening/`.
> Convención: ver `docs/traceability/README.md`.
> Estado: secciones 1–9 verificadas (unit/UI + integración sobre DB real,
> 2026-12-28); cobertura events: server 89.64% stmts / 90.16% lines, client
> 88.07% stmts / 89.15% lines. Pendiente: commit y archivo del change.

## Backend bugs críticos (tasks 1.1–1.3)

| Requisito   | Escenario                              | Task | Código                                                             | Prueba                                                                           | Evidencia            |
| ----------- | -------------------------------------- | ---- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- | -------------------- |
| RN-EVT-005  | Doble delete responde 409 una sola vez | 1.1  | `apps/server/src/modules/events/controller.ts` (`deleteEventById`) | `events-controller-delete.unit.test.ts`                                          | Verificado (batch 1) |
| RN-RSVP-001 | Registro mismo día con inicio futuro   | 1.2  | `apps/server/src/modules/events/attendee/service.ts` (`register`)  | `attendee/event-rsvp-register.unit.test.ts`                                      | Verificado (batch 1) |
| RN-EVT-010  | PATCH persiste `eventTypeId`           | 1.3  | `service.ts` + `dao.ts` (`updateEventById`)                        | `events-service-update-type.unit.test.ts`, `events-dao-update-type.unit.test.ts` | Verificado (batch 1) |
| RN-EVT-011  | PATCH setea `updatedBy`/`updatedOn`    | 2.4  | `controller.ts`, `service.ts`, `dao.ts`                            | `events-service-update-audit.unit.test.ts`                                       | Verificado (batch 2) |

## Schema y migración (tasks 2.1–2.7)

| Requisito               | Escenario                                           | Task     | Código                                                       | Prueba                                                                     | Evidencia            |
| ----------------------- | --------------------------------------------------- | -------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- | -------------------- |
| RN-RSVP-007             | `registration_log.changedBy` FK a `users.id`        | 2.1, 2.2 | `prisma/schema.prisma`, `prisma/migrations/20261227000000_*` | Verificación de migración en DB scratch `projectone_migrate_check`         | Verificado (batch 2) |
| C-06                    | `capacity = 0` documentado como ilimitado           | 2.3      | `prisma/schema.prisma`, `docs/modules/events.md`             | Revisión documental                                                        | Verificado (batch 2) |
| RN-RSVP-006b            | `changedBy` null aceptado                           | 2.1      | `prisma/schema.prisma` (`changedBy Int?`)                    | `attendee/event-rsvp-audit.unit.test.ts`                                   | Verificado (batch 2) |
| —                       | `updatedBy` + relación `userEventUpdated`           | 2.4      | `prisma/schema.prisma`, `migrations/20261227000001_*`        | `events-service-update-audit.unit.test.ts`                                 | Verificado (batch 2) |
| —                       | Auditoría preservada (`attendee` onDelete Restrict) | 2.5      | `prisma/schema.prisma`, `migrations/20261227000001_*`        | Revisión de migración                                                      | Verificado (batch 2) |
| —                       | Índice duplicado eliminado (`attendees`)            | 2.6      | `prisma/schema.prisma`, `migrations/20261227000001_*`        | Revisión de migración                                                      | Verificado (batch 2) |
| RN-EVT-007 / RN-EVT-015 | Filtro `upcoming`/`past` en `BUSINESS_TIMEZONE`     | 2.7      | `businessTimeZone.ts`, `dao.ts` (`buildEventStatusFilter`)   | `businessTimeZone.unit.test.ts`, `events-dao-status-timezone.unit.test.ts` | Verificado (batch 2) |

## Frontend alineación (tasks 3.1–3.5)

| Requisito               | Escenario                                     | Task     | Código                                                                                                               | Prueba                                                     | Evidencia            |
| ----------------------- | --------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------- |
| RN-CAL-001 / RN-CAL-002 | Color por `eventTypes.code` con fallback gris | 3.1, 3.2 | `apps/client/src/modules/home/components/EventCalendar.jsx`, `events/components/EventList.jsx` (`getEventTypeColor`) | Tests de `EventCalendar` / `EventList` (snapshot/behavior) | Verificado (batch 3) |
| RN-EVT-009              | `speaker` opcional en cliente (Zod)           | 3.3      | `apps/client/src/modules/events/utils/schema.js`                                                                     | `utils/schema.unit.test.js`                                | Verificado (batch 3) |
| RN-CAL-005              | Agrupación normalizada a `yyyy-MM-dd`         | 3.4      | `EventList.jsx` (`toDateKey`)                                                                                        | `EventList.behavior.ui.test.jsx`                           | Verificado (batch 3) |
| RN-CAL-006              | Cupos y estado de asistencia visibles         | 3.5      | `EventList.jsx` (`formatCapacity`, badges `userStatus`)                                                              | `EventList.behavior.ui.test.jsx`                           | Verificado (batch 3) |

## Filtros completos en cliente (tasks 4.1–4.3)

| Requisito               | Escenario                                                             | Task | Código                                                                       | Prueba                                            | Evidencia            |
| ----------------------- | --------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------- | ------------------------------------------------- | -------------------- |
| RN-CAL-003 / RN-EVT-007 | Filtros enviados al backend (type, fechas, speaker, status, modality) | 4.1  | `apps/client/src/modules/events/api/eventsAPI.js` (`buildEventsQueryParams`) | `api/eventsAPI.unit.test.js`                      | Verificado (batch 4) |
| RN-CAL-003              | Controles de filtro en la página Events                               | 4.2  | `pages/Events.jsx` (`buildEventsRequestArgs`, `useEventsQueryState`)         | `pages/Events.filters.ui.test.jsx`                | Verificado (batch 4) |
| RN-CAL-003              | Formulario de filtros completo y accesible                            | 4.3  | `components/EventFiltersForm.jsx`                                            | `components/EventFiltersForm.filters.ui.test.jsx` | Verificado (batch 4) |

## RSVP frontend + restore (tasks 5.1–5.4)

| Requisito                | Escenario                                            | Task | Código                                                                                                                                                                         | Prueba                                                                                                                                                                    | Evidencia                         |
| ------------------------ | ---------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| RN-CAL-004               | `AttendButton` por evento en la lista                | 5.1  | `components/EventList.jsx`, `pages/Events.jsx`, `service.ts`/`dao.ts` (`userStatus`)                                                                                           | `components/EventList.attend.ui.test.jsx`, `pages/Events.attend.ui.test.jsx`, `events-service-user-status.unit.test.ts`, `events-dao-user-status.unit.test.ts`            | Verificado (2026-12-28)           |
| RN-CAL-004 / RN-RSVP-005 | Registro/cancelación/waitlist desde la UI            | 5.2  | `components/AttendButton.jsx`, `eventsAPI.js`                                                                                                                                  | `components/AttendButton.ui.test.jsx`, `EventList.attend.ui.test.jsx`                                                                                                     | Verificado (2026-12-28)           |
| RN-EVT-004 / RN-EVT-012  | `POST /:id/restore` con `canDeleteEvents`            | 5.3  | `routes.ts`, `controller.ts`, `service.ts` (`restoreEventById`), `dao.ts`                                                                                                      | `events-controller-restore.unit.test.ts`, `events-service-restore.unit.test.ts`                                                                                           | Verificado (2026-12-28)           |
| RN-RSVP-009 / RN-EVT-006 | Registro bloqueado en evento soft-deleted            | 5.3  | `attendee/service.ts` (`register`), `attendee/dao.ts` (`findEventById` incluye `deletedAt`)                                                                                    | `attendee/event-rsvp-register.unit.test.ts`                                                                                                                               | Verificado (2026-12-28)           |
| RN-RSVP-002              | Política de cancelación en eventos pasados (400)     | 5.3  | `attendee/service.ts` (`cancel`)                                                                                                                                               | `attendee/event-rsvp-cancel.unit.test.ts`                                                                                                                                 | Verificado (2026-12-28)           |
| —                        | Notificación al salir de waitlist / evento cancelado | 5.4  | `attendee/service.ts` (`promoteFromWaitlist`, `updateAttendeeStatus`), `events/service.ts` (`deleteEventById`), `sse/busBridge.ts`, `hooks/useEventAttendanceNotifications.js` | `events-service-soft-delete-notifications.unit.test.ts`, `event-rsvp-promote.unit.test.ts`, `sse-busbridge.unit.test.ts`, `useEventAttendanceNotifications.unit.test.jsx` | Implementada vía SSE (2026-12-28) |

## Capacidad y validación avanzada (tasks 6.1–6.2)

| Requisito                 | Escenario                                                         | Task | Código                                                                                                    | Prueba                                        | Evidencia               |
| ------------------------- | ----------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------- |
| RN-EVT-001 / RN-EVT-002   | `startTime < endTime` en PATCH parcial contra valor persistido    | 6.1  | `apps/server/src/modules/events/service.ts` (`assertTimeRangeStillValid`)                                 | `events-service-update-times.unit.test.ts`    | Verificado (2026-12-28) |
| RN-EVT-013 / RN-RSVP-004b | Capacidad < attendeeCount rechazada; subir promueve waitlist FIFO | 6.2  | `service.ts` (`assertCapacityNotBelowAttendees`, `shouldPromoteForCapacity`, `promoteWaitlistToCapacity`) | `events-service-update-capacity.unit.test.ts` | Verificado (2026-12-28) |

## i18n (tasks 7.1–7.2)

| Requisito                | Escenario                                                                                | Task | Código                                                                                                                                 | Prueba                                                                                                                                       | Evidencia               |
| ------------------------ | ---------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| NFR i18n                 | Etiquetas de modalidad, estado y cupos con claves i18n (fallback al código en modalidad) | 7.1  | `components/EventList.jsx` (`getModalityLabel`, `formatCapacity`), `components/AttendeeStatus.jsx`, `locale/en.json`, `locale/es.json` | `components/EventList.modality.i18n.ui.test.jsx`, `AttendeeStatus.ui.test.jsx`, `AttendeeList.ui.test.jsx`, `EventList.behavior.ui.test.jsx` | Verificado (2026-12-28) |
| RN-EVT-009b / RN-EVT-014 | `speaker` ≤ 50 y `title` ≤ 100 (schema, Joi, Zod + migración)                            | 7.2  | `prisma/schema.prisma`, `migrations/20261228000000_*`, `schemas/events.joi.ts`, `utils/schema.js`, locales                             | `events-validation.unit.test.ts`, `utils/schema.unit.test.js`                                                                                | Verificado (2026-12-28) |

## Tests de concurrencia e integración (tasks 8.1–8.5)

| Requisito                            | Escenario                                                                       | Task | Código / Prueba                                                                                                                        | Evidencia                    |
| ------------------------------------ | ------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| RN-RSVP-003                          | Último asiento bajo concurrencia (`Promise.allSettled`, DB real)                | 8.1  | `tests/integration/events/events-rsvp-concurrency.integration.test.ts` (2 tests)                                                       | Verificado (2026-12-28)      |
| RN-RSVP-001, 002, 004, 005, 006, 009 | Integración RSVP (registro, idempotencia, waitlist, capacidad, admin lifecycle) | 8.2  | `tests/integration/events/events-rsvp.integration.test.ts` (8 tests); `events-restore.integration.test.ts` (3 tests)                   | Verificado (2026-12-28)      |
| RN-RSVP-008                          | Autorización RSVP (USER solo sobre sí mismo; admin endpoints 403)               | 8.3  | `tests/integration/events/events-rsvp-authorization.integration.test.ts` (3 tests)                                                     | Verificado (2026-12-28)      |
| RN-EVT-010                           | Regresión PATCH tipo de evento (integración)                                    | 8.4  | `events-service-update-type.unit.test.ts` + `events-dao-update-type.unit.test.ts` + `events-restore.integration.test.ts`               | Verificado (2026-12-28)      |
| —                                    | Cobertura ≥ 80% en server y client para `events`                                | 8.5  | Server: 89.64% stmts / 87.01% branch / 86.95% funcs / 90.16% lines. Client: 88.07% stmts / 74.18% branch / 76.85% funcs / 89.15% lines | Verificado (stmts/lines ≥80) |

## Verificación final (tasks 9.1–9.4)

| Requisito | Entregable                                         | Task | Evidencia                                                                               |
| --------- | -------------------------------------------------- | ---- | --------------------------------------------------------------------------------------- |
| —         | `openspec validate events-model-hardening`         | 9.1  | Validado (2026-12-28)                                                                   |
| —         | Tests unit + integration server y client           | 9.2  | Server 33 archivos / 237 tests (unit+integration events); Client 16 archivos / 60 tests |
| —         | RTM `docs/traceability/events-model-hardening.md`  | 9.3  | Creado (este documento)                                                                 |
| —         | `docs/modules/events.md` y `docs/modules/INDEX.md` | 9.4  | Actualizados                                                                            |
