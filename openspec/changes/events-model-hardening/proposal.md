# Proposal

## Why

El módulo `events` acumula bugs críticos (respuesta duplicada en delete, registro bloqueado para eventos del mismo día, tipo de evento no persiste en PATCH), inconsistencias front/back (calendario con colores por defecto, `speaker` obligatorio solo en cliente), brecha de filtros en la API del cliente y deuda de RSVP (integración frontend y tests de concurrencia pendientes en `add-event-rsvp`). Se requiere un change de hardening que cierre este backlog de forma trazable antes de avanzar con `add-event-reminders` y `add-ical-export`.

## What Changes

- Fix en `events/controller.ts`: agregar `return` tras el branch 409 de `deleteEventById` para evitar respuesta duplicada.
- Fix en `attendee/service.ts`: corregir comparación de fecha en `register` para permitir registro a eventos del mismo día (usar inicio del evento, no solo `eventDate`).
- Fix en `service.ts`/`dao.ts`: incluir `type` en `updateData` para que PATCH de tipo persista.
- Agregar `updatedBy` a `events` (auditoría) y FK `changedBy → users` en `registration_log`.
- Crear `POST /:id/restore` con `canDeleteEvents` (deprecar restore por PATCH).
- Validar capacidad en edición (rechazar si < attendeeCount; promover waitlist al subir).
- Ajustar longitudes: speaker ≥ 50, title ≥ 100.
- Definir `BUSINESS_TIMEZONE` (UTC por defecto) para upcoming/past.
- Alinear `EventCalendar.jsx` para mapear colores/bullets usando `event.eventTypes?.code` en lugar de descripción en mayúsculas.
- Alinear validación de `speaker`: hacerlo opcional en el schema Zod del cliente (consistente con Joi backend).
- Ampliar `eventsAPI.js` para enviar todos los filtros soportados por el backend (type, fechas, speaker, status, modality) y actualizar `Events.jsx` para usarlos.
- Integrar `AttendButton` en las páginas de evento (completar task 9.4 de `add-event-rsvp`).
- Completar tests de concurrencia/integración de RSVP (task 11.1–11.4 de `add-event-rsvp`) con DB real.
- Cambio de schema Prisma: agregar `updatedBy` a `events`, FK `changedBy → users` en `registration_log`, cambiar `attendee → onDelete: Restrict`, documentar `capacity = 0`, quitar índice duplicado.
- Definir `BUSINESS_TIMEZONE` (UTC por defecto) para cálculo de upcoming/past.
- i18n de etiquetas de modalidad en `EventList.jsx` y normalización de `eventDate` a `yyyy-MM-dd`.
- Ajustar longitudes: speaker ≥ 50 chars, title ≥ 100.

## Capabilities

### New Capabilities

- `events-management`: CRUD de eventos con soft-delete/restore, filtros combinados, paginación, tipos y validación de modalidad.
- `event-rsvp`: registro/cancelación/promoción de asistentes, capacidad con lock optimista, auditoría de transiciones.
- `events-calendar-integration`: integración del calendario frontend con el payload real de eventos y mapeo de colores.

### Modified Capabilities

- `soft-delete-rsvp-intersection`: ajustar intersección soft-delete/RSVP si cambia el comportamiento de delete con asistentes (delta: bloquear register en eventos borrados/cancelados).

## Impact

- Código: `apps/server/src/modules/events/**`, `apps/client/src/modules/events/**`, `apps/client/src/modules/home/components/EventCalendar*.jsx`, `apps/server/prisma/schema.prisma`.
- API: sin cambios breaking; se añaden filtros opcionales a `getAllEvents` y `POST /:id/restore` (nuevo, deprecando restore por PATCH).
- Dependencias: depende de `add-event-rsvp` (en progreso, 39/52) y desbloquea `add-event-reminders` y `add-ical-export`.
- Migración: nueva migración Prisma (updatedBy, FK changedBy, Restrict, longitudes).

## Non-goals

- No se implementan recordatorios (cubiertos por `add-event-reminders`).
- No se implementa exportación iCal (cubierta por `add-ical-export`).
- No se añade notificación SSE (cubierta por `add-sse-notification-infrastructure`), salvo notificación simple opcional al salir de waitlist.
- No se cambia el modelo de capacidad a un valor nullable (se documenta `0 = ilimitado`).

## Riesgos

- La migración de FK `changedBy` puede fallar si existen registros con `changedBy` inválido; requiere backfill o `SET NULL`.
- La integración de filtros completos en el cliente puede romper tests de snapshot existentes.
- El fix de fecha en `register` puede permitir registros tardíos si no se valida también `endTime`.
- Concurrencia RSVP: tests con DB real; si fallan, revisar lock optimista.
- Cambio de longitudes (VarChar) requiere migración y puede afectar datos existentes.

## Dependencias

- `add-event-rsvp` (en progreso, 39/52).
- `add-sse-notification-infrastructure` (para notificación opcional).
- `add-ical-export` (spec-only).
