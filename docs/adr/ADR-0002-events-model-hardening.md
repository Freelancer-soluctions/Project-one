# ADR-0002 — Events model hardening: timezone, audit FK, restore endpoint, capacity semantics

- Status: Accepted
- Date: 2026-12-27
- Change: `events-model-hardening`

## Context

El módulo `events` calcula upcoming/past con la hora UTC del servidor, lo que desfasa eventos para zonas como Colombia (UTC-5) (R-02/R-04). La auditoría de RSVP (`registration_log.changedBy`) no tiene FK a `users`, permitiendo valores inválidos. El restore de eventos se hace vía PATCH con `canEditEvents` (menos permiso que delete). La capacidad se edita sin reglas (puede quedar por debajo de confirmados). Las longitudes de `speaker` (20) y `title` (50) son insuficientes.

## Decision

1. **Timezone**: introducir `BUSINESS_TIMEZONE` (default UTC, configurable por env) y usarlo en `buildEventStatusFilter` (dao) y `register` (attendee/service). Requiere `findEventById` seleccione `startTime` y actualizar `EventCapacityRow`.
2. **Audit FK**: agregar `updatedBy Int?` a `events` y FK `changedBy → users.id` (nullable) en `registration_log`, con backfill inválidos→NULL. Cambiar `attendee → onDelete: Restrict` para preservar auditoría.
3. **Restore endpoint**: crear `POST /:id/restore` con `canDeleteEvents`, deprecando restore por PATCH (mantener temporalmente por compatibilidad).
4. **Capacidad en edición**: rechazar si nueva capacity < attendeeCount; al subirla, promover waitlist FIFO hasta capacidad o waitlist vacía.
5. **Longitudes**: speaker ≥ 50 chars, title ≥ 100 (schema + Joi + Zod), con migración.
6. **Índice duplicado**: quitar `@@index([eventId, userId])` redundante con `@@unique`.

## Consequences

- Migración Prisma requerida (expand/contract); backfill antes de FK.
- `EventCapacityRow` y fixture `eventCapacityRow` deben incluir `startTime`.
- Tests de filtros combinados deben usar `BUSINESS_TIMEZONE`.
- Restore por PATCH queda deprecado pero funcional hasta migración completa.
- Rollback: revertir migración y código.
