# Proposal

## Why

El módulo `events` acumula bugs críticos (respuesta duplicada en delete, registro bloqueado para eventos del mismo día), inconsistencias front/back (calendario con colores por defecto, `speaker` obligatorio solo en cliente), brecha de filtros en la API del cliente y deuda de RSVP (integración frontend y tests de concurrencia pendientes en `add-event-rsvp`). Se requiere un change de hardening que cierre este backlog de forma trazable antes de avanzar con `add-event-reminders` y `add-ical-export`.

## What Changes

- Fix en `events/controller.ts`: agregar `return` tras el branch 409 de `deleteEventById` para evitar respuesta duplicada.
- Fix en `attendee/service.ts`: corregir comparación de fecha en `register` para permitir registro a eventos del mismo día (usar inicio del evento, no solo `eventDate`).
- Alinear `EventCalendar.jsx` para mapear colores/bullets usando `event.eventTypes?.code`/`description` en lugar de descripción en mayúsculas.
- Alinear validación de `speaker`: hacerlo opcional en el schema Zod del cliente (consistente con Joi backend).
- Ampliar `eventsAPI.js` para enviar todos los filtros soportados por el backend (type, fechas, speaker, status, modality) y actualizar `Events.jsx` para usarlos.
- Integrar `AttendButton` en las páginas de evento (completar task 9.4 de `add-event-rsvp`).
- Completar tests de concurrencia/integración de RSVP (task 11.1–11.3 de `add-event-rsvp`).
- Cambio de schema Prisma: agregar FK `changedBy → users` en `registration_log` y documentar `capacity = 0` como "ilimitado" en schema y API.
- i18n de etiquetas de modalidad en `EventList.jsx` y normalización de `eventDate` a `yyyy-MM-dd` para agrupación.

## Capabilities

### New Capabilities

- `events-management`: CRUD de eventos con soft-delete/restore, filtros combinados, paginación, tipos y validación de modalidad.
- `event-rsvp`: registro/cancelación/promoción de asistentes, capacidad con lock optimista, auditoría de transiciones.
- `events-calendar-integration`: integración del calendario frontend con el payload real de eventos y mapeo de colores.

### Modified Capabilities

- `soft-delete-rsvp-intersection`: ajustar intersección soft-delete/RSVP si cambia el comportamiento de delete con asistentes.

## Impact

- Código: `apps/server/src/modules/events/**`, `apps/client/src/modules/events/**`, `apps/client/src/modules/home/components/EventCalendar*.jsx`, `apps/server/prisma/schema.prisma`.
- API: sin cambios breaking; se añaden filtros opcionales a `getAllEvents`.
- Dependencias: depende de `add-event-rsvp` (en progreso) y desbloquea `add-event-reminders` y `add-ical-export`.
- Migración: nueva migración Prisma para FK `changedBy`.

## Non-goals

- No se implementan recordatorios (cubiertos por `add-event-reminders`).
- No se implementa exportación iCal (cubierta por `add-ical-export`).
- No se añade notificación SSE (cubierta por `add-sse-notification-infrastructure`).
- No se cambia el modelo de capacidad a un valor nullable (se documenta `0 = ilimitado`).

## Riesgos

- La migración de FK `changedBy` puede fallar si existen registros con `changedBy` inválido; requiere backfill o `SET NULL`.
- La integración de filtros completos en el cliente puede romper tests de snapshot existentes.
- El fix de fecha en `register` puede permitir registros tardíos si no se valida también `endTime`.

## Dependencias

- `add-event-rsvp` (en progreso, 39/52).
- `add-sse-notification-infrastructure` (para futuros recordatorios).
- `add-ical-export` (spec-only).
