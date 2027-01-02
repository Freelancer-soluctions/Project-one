# Design

## Context

El módulo events ya implementa CRUD, soft-delete, RSVP con lock optimista y filtros en backend. El frontend (Events page, EventCalendar, AttendButton) está parcialmente integrado. El change corrige bugs y cierra brechas sin reescribir el módulo. Ver `proposal.md` - Why. ADR: `docs/adr/ADR-events-model-hardening.md`.

## Goals / Non-Goals

**Goals:**

- Corregir los bugs críticos (doble respuesta en delete, fecha en register, tipo en PATCH).
- Alinear cliente/servidor (speaker, colores de calendario, filtros).
- Integrar RSVP en la UI y completar tests de concurrencia con DB real.
- Agregar `updatedBy`, FK `changedBy`, Restrict, documentar `capacity=0`, quitar índice duplicado.
- Definir `BUSINESS_TIMEZONE` (UTC por defecto) para upcoming/past.
- Mantener compatibilidad de API (solo filtros opcionales nuevos + `POST /:id/restore`).

**Non-Goals:**

- No implementar recordatorios, iCal ni SSE (changes separados), salvo notificación opcional simple.
- No cambiar capacidad a nullable.
- No introducir eventos recurrentes.

## Decisions

### D1: Fix de delete sin cambiar firma

- **Decisión:** agregar `return` tras el branch 409 en `controller.ts:deleteEventById`. Alternativa (reestructurar con early return) rechazada por diff mínimo.
- **Rationale:** evita respuesta duplicada sin tocar contrato HTTP.

### D2: Comparación de fecha en register (timezone)

- **Decisión:** reemplazar `new Date(event.eventDate) < new Date()` por comparación contra `eventDate + startTime` en `BUSINESS_TIMEZONE` (UTC por defecto, configurable por env). Requiere `findEventById` seleccione `startTime` y actualizar `EventCapacityRow` (`attendee/types.ts:30-32`) y fixture `eventCapacityRow` (`attendee/rsvp-fixtures.ts:37-45`).
- **Rationale:** permite registro a eventos del mismo día aún no iniciados, bloquea los ya pasados; timezone configurable evita desfase para Colombia (UTC-5).
- **Alternativas:** comparar solo día (rechazada, permite registros a eventos ya iniciados).

### D3: Mapeo de colores en calendario

- **Decisión:** cambiar `getEventColor` para keyed por `event.eventTypes?.code` con fallback gris, y ajustar los call sites que usaban `eventTypeDescription`.
- **Rationale:** el backend devuelve `eventTypes: { code, description }`, no descripción en mayúsculas.

### D4: speaker opcional en cliente

- **Decisión:** relajar Zod en `schema.js` para `speaker` optional, alineando con Joi.
- **Rationale:** backend es fuente de verdad; cliente no debe ser más restrictivo.

### D5: Filtros completos en eventsAPI

- **Decisión:** ampliar `getAllEvents` para enviar todos los filtros del backend y exponer controles en `Events.jsx` + `EventFiltersForm.jsx`.
- **Rationale:** paridad con backend ya implementado.

### D6: FK changedBy + updatedBy + Restrict con migración expand/contract

- **Decisión:** agregar `updatedBy Int?` a `events` (relación `userEventUpdated`) y FK `changedBy → users.id` (nullable) en `registration_log` con migración; backfill de valores inválidos a NULL antes de aplicar constraint; cambiar `attendee → onDelete: Restrict`. Controller/service deben recibir `req.userId` para set `updatedBy`.
- **Rationale:** preserva integridad referencial y auditoría sin romper datos existentes.
- **Rollback:** revertir migración (drop FK, drop updatedBy) y código.

### D7: Integración AttendButton

- **Decisión:** renderizar `AttendButton` en `EventList`/`Events` por evento, usando hooks RSVP existentes.
- **Rationale:** completa task 9.4 de `add-event-rsvp`.

### D8: Fix bug tipo de evento en PATCH

- **Decisión:** en `service.updateEventById`, incluir `type` en `dataToSave` cuando `foreignKeys.type` esté definido; en `dao.updateEventById`, conectar `eventTypes` cuando `data.type !== undefined` (o basado en `foreignKeys.type`). Agregar test de regresión.
- **Rationale:** hoy `data.type` siempre es undefined porque service desestructura `type` fuera de `restData` (`service.ts:264`).

### D9: Restore endpoint

- **Decisión:** crear `POST /:id/restore` con `canDeleteEvents` y deprecar restore por PATCH (`deletedAt = null`). Mantener PATCH temporalmente por compatibilidad.
- **Rationale:** restore con menos permiso que delete es brecha; endpoint explícito mejora auditoría.

### D10: Capacidad en edición

- **Decisión:** rechazar nueva capacity < attendeeCount (400); al subirla, loop `promoteFromWaitlist` FIFO hasta capacidad o waitlist vacía.
- **Rationale:** evita inconsistencias de capacidad vs confirmados.

### D11: Longitudes

- **Decisión:** speaker ≥ 50 chars, title ≥ 100 (schema Prisma VarChar + Joi + Zod), con migración.
- **Rationale:** 20/50 son insuficientes para nombres completos/títulos.

## Risks / Trade-offs

- [FK changedBy con datos inválidos] → backfill a NULL en migración; rollback = drop FK.
- [Tests de snapshot rotos por nuevos filtros] → actualizar snapshots en el mismo PR.
- [Concurrencia RSVP] → tests con `Promise.allSettled` sobre el último asiento con DB real; si fallan, revisar lock optimista.
- [i18n de modalidad] → agregar claves en EN/ES; fallback a código si falta traducción.
- [BUSINESS_TIMEZONE] → default UTC; cambiar env var impacta cálculo de upcoming/past; actualizar tests de filtros combinados.
- [Longitudes] → migración de VarChar; verificar datos existentes no excedan nuevos límites.

## Migration Plan

1. Backfill `registration_log.changedBy` inválidos → NULL.
2. Aplicar migración Prisma (updatedBy, FK changedBy, Restrict, longitudes, quitar índice duplicado).
3. Regenerar Prisma client.
4. Deploy backend + frontend juntos (sin breaking changes; restore PATCH mantenido).
5. Rollback: revertir migración y código.

## Threat Model (data/audit)

- **Tampering de changedBy**: mitigado con FK nullable + backfill; solo usuarios autenticados con permisos pueden cambiar status.
- **Integridad de auditoría**: `Restrict` evita borrado silencioso de registration_log al borrar attendee; preserva trazabilidad.
- **Fail-closed**: endpoints RSVP requieren verifyToken + RBAC; un USER solo actúa sobre sí mismo salvo `canManageAttendees`.
- **Soft-delete + RSVP**: bloquear register en eventos con `deletedAt != null` o cancelados; política de cancelación en eventos pasados documentada.

## Open Questions

Ninguno bloqueante.
