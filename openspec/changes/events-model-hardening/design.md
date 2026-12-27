# Design

## Context

El módulo events ya implementa CRUD, soft-delete, RSVP con lock optimista y filtros en backend. El frontend (Events page, EventCalendar, AttendButton) está parcialmente integrado. El change corrige bugs y cierra brechas sin reescribir el módulo. Ver `proposal.md` - Why.

## Goals / Non-Goals

**Goals:**

- Corregir los 2 bugs críticos (doble respuesta en delete, fecha en register).
- Alinear cliente/servidor (speaker, colores de calendario, filtros).
- Integrar RSVP en la UI y completar tests de concurrencia.
- Agregar FK `changedBy → users` y documentar `capacity=0`.
- Mantener compatibilidad de API (solo filtros opcionales nuevos).

**Non-Goals:**

- No implementar recordatorios, iCal ni SSE (changes separados).
- No cambiar capacidad a nullable.

## Decisions

### D1: Fix de delete sin cambiar firma

- **Decisión:** agregar `return` tras el branch 409 en `controller.ts:deleteEventById`. Alternativa (reestructurar con early return) rechazada por diff mínimo.
- **Rationale:** evita respuesta duplicada sin tocar contrato HTTP.

### D2: Comparación de fecha en register

- **Decisión:** reemplazar `new Date(event.eventDate) < new Date()` por comparación contra `eventDate + startTime` (construir Date combinando fecha y hora UTC). Alternativa (solo comparar día) rechazada porque permite registros a eventos ya iniciados.
- **Rationale:** permite registro a eventos del mismo día aún no iniciados, bloquea los ya pasados.

### D3: Mapeo de colores en calendario

- **Decisión:** cambiar `getEventColor` para keyed por `event.eventTypes?.code` con fallback gris, y ajustar los call sites que usaban `eventTypeDescription`.
- **Rationale:** el backend devuelve `eventTypes: { code, description }`, no descripción en mayúsculas.

### D4: speaker opcional en cliente

- **Decisión:** relajar Zod en `schema.js` para `speaker` optional, alineando con Joi.
- **Rationale:** backend es fuente de verdad; cliente no debe ser más restrictivo.

### D5: Filtros completos en eventsAPI

- **Decisión:** ampliar `getAllEvents` para enviar todos los filtros del backend y exponer controles en `Events.jsx`.
- **Rationale:** paridad con backend ya implementado.

### D6: FK changedBy con migración expand/contract

- **Decisión:** agregar FK `changedBy → users.id` (nullable) con migración; backfill de valores inválidos a NULL antes de aplicar constraint.
- **Rationale:** preserva integridad referencial sin romper datos existentes.

### D7: Integración AttendButton

- **Decisión:** renderizar `AttendButton` en `EventList`/`Events` por evento, usando hooks RSVP existentes.
- **Rationale:** completa task 9.4 de `add-event-rsvp`.

## Risks / Trade-offs

- [FK changedBy con datos inválidos] → backfill a NULL en migración; rollback = drop FK.
- [Tests de snapshot rotos por nuevos filtros] → actualizar snapshots en el mismo PR.
- [Concurrencia RSVP] → tests con `Promise.allSettled` sobre último asiento; si fallan, revisar lock optimista.
- [i18n de modalidad] → agregar claves en EN/ES; fallback a código si falta traducción.

## Migration Plan

1. Backfill `registration_log.changedBy` inválidos → NULL.
2. Aplicar migración Prisma (FK).
3. Regenerar Prisma client.
4. Deploy backend + frontend juntos (sin breaking changes).
5. Rollback: revertir migración (drop FK) y código.

## Open Questions

Ninguno bloqueante.
