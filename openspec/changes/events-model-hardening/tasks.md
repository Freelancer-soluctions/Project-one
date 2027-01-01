# Tasks

## 1. Backend bugs críticos

- [x] 1.1 Fix doble respuesta en delete: agregar `return` tras branch 409 en `apps/server/src/modules/events/controller.ts:deleteEventById` y verificar que el test de soft-delete pase
- [x] 1.2 Fix comparación de fecha en register: reemplazar `new Date(event.eventDate) < new Date()` por comparación contra `eventDate + startTime` en `apps/server/src/modules/events/attendee/service.ts` y verificar test de register same-day
- [x] 1.3 Fix bug: tipo de evento no se actualiza en PATCH — incluir `type` en `updateData` (service/dao) + test de regresión (service.ts:264, dao.ts:301-320)

## 2. Schema y migración

- [x] 2.1 Backfill `registration_log.changedBy` inválidos a NULL y agregar FK a `users.id` en `apps/server/prisma/schema.prisma`
- [x] 2.2 Crear migración Prisma y regenerar client; verificar `prisma migrate dev` sin errores
- [x] 2.3 Documentar `capacity = 0` como "ilimitado" en schema (comentario) y en docs de API
- [x] 2.4 Agregar `updatedBy Int?` a `events` + relación `userEventUpdated` y FK; backfill
- [x] 2.5 Cambiar `registration_log.attendee → onDelete: Restrict` (preservar auditoría)
- [x] 2.6 Quitar `@@index([eventId, userId])` duplicado del `@@unique` (P2)
- [x] 2.7 Definir `BUSINESS_TIMEZONE` y usarlo en `buildEventStatusFilter` (dao.ts) y `register` (attendee/service.ts)

## 3. Frontend alineación

- [x] 3.1 Alinear `getEventColor` en `apps/client/src/modules/home/components/EventCalendar.jsx` para usar `event.eventTypes?.code` con fallback gris
- [x] 3.2 Ajustar call sites que usaban `eventTypeDescription` para usar `eventTypes.code/description`
- [x] 3.3 Relajar Zod en `apps/client/src/modules/events/utils/schema.js` para `speaker` optional
- [x] 3.4 Normalizar `eventDate` a `yyyy-MM-dd` en `EventList.jsx` para agrupación
- [x] 3.5 Mostrar cupos y estado de asistencia en `EventList`/`Events` (cupos disponibles, CONFIRMED/WAITLIST)

## 4. Filtros completos en cliente

- [x] 4.1 Ampliar `getAllEvents` en `apps/client/src/modules/events/api/eventsAPI.js` para enviar type, dateFrom, dateTo, speaker, status, modality
- [x] 4.2 Agregar controles de filtro en `apps/client/src/modules/events/pages/Events.jsx` y verificar request incluye filtros
- [x] 4.3 Completar filtros en `EventFiltersForm.jsx` (type, fechas, speaker, status, modality)

## 5. RSVP frontend integration

- [x] 5.1 Integrar `AttendButton` en `EventList`/`Events` por evento (completar task 9.4 de add-event-rsvp)
- [x] 5.2 Verificar registro/cancelación/waitlist desde la UI con tests RTL
- [x] 5.3 Crear `POST /:id/restore` con `canDeleteEvents`; bloquear register en eventos borrados/cancelados; definir política de cancelación en eventos pasados
- [x] 5.4 (Opcional) Notificación al usuario al salir de waitlist o cancelarse el evento — IMPLEMENTADA vía `notificationBus` + SSE: `BUS_EVENTS.WAITLIST_PROMOTED` (promoción FIFO en `promoteFromWaitlist` y promoción manual admin) y `BUS_EVENTS.EVENT_CANCELLED` (soft-delete notifica a asistentes CONFIRMED/WAITLIST); `sse/busBridge` los mapea a `event:waitlist-promoted` / `event:cancelled` y el cliente muestra toasts (`useEventAttendanceNotifications` montado en `App`). Tests unitarios server (`events-service-soft-delete-notifications`, `event-rsvp-promote`) y cliente (`useEventAttendanceNotifications.unit.test`).

## 6. Capacidad y validación avanzada

- [x] 6.1 Validar `startTime < endTime` en PATCH parcial cruzando contra valor persistido (updateEventById)
- [x] 6.2 Capacidad en edición: rechazar si nueva capacity < attendeeCount; al subirla, promover waitlist FIFO hasta capacidad o waitlist vacía

## 7. i18n

- [x] 7.1 Reemplazar etiquetas hardcodeadas de modalidad en `EventList.jsx` por claves i18n (EN/ES) con fallback
- [x] 7.2 Ajustar longitudes: speaker ≥ 50 chars, title ≥ 100 (schema + joi + Zod)

## 8. Tests de concurrencia e integración

- [x] 8.1 Implementar test de concurrencia para último asiento con `Promise.allSettled` en `tests/integration/events/events-rsvp-concurrency.integration.test.ts` (DB real)
- [x] 8.2 Completar tests de integración RSVP (tasks 11.1-11.4 de add-event-rsvp)
- [x] 8.3 Tests de autorización RSVP (un USER solo sobre sí mismo salvo canManageAttendees)
- [x] 8.4 Test de regresión: tipo de evento se actualiza vía PATCH
- [x] 8.5 Verificar cobertura del módulo events (medición registrada)
  - **Evidencia 2026-12-28 (medición dirigida con `--coverage.include` al módulo events):**
    - Server (`src/modules/events/**` + `tests/integration/events`): 38 archivos / 266 tests PASS → statements **94.13%**, branches **86.95%**, functions **91.57%**, lines **94.95%** (todas las métricas ≥80%).
    - Client (`src/modules/events/**`): 17 archivos / 62 tests PASS → statements **88.00%**, branches **74.03%**, functions **76.98%**, lines **89.23%** (statements/lines ≥80%; branches/functions por debajo de 80 — gap conocido en ramas de componentes UI, sin bloquear el gate de statements/lines).

## 9. Verificación final

- [x] 9.1 Ejecutar `openspec validate events-model-hardening`
- [x] 9.2 Ejecutar tests unit + integration de server y client para events
- [x] 9.3 Actualizar RTM en `docs/traceability/events-model-hardening.md`
- [x] 9.4 Actualizar estado del módulo en `docs/modules/events.md` y INDEX.md
