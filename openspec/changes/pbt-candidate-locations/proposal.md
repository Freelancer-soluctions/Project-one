# Proposal: pbt-candidate-locations

## Why

El change `pbt-hardening` cerró gaps de cobertura y spec drift, pero la adopción de PBT en el repo es aún parcial. El análisis del researcher (2026-11-06) identificó ~25 candidatos adicionales distribuidos en utils, parsers, schemas, services y store, priorizados por valor y testabilidad. El change `ci-pbt-gaps-implementation` ya cubre los P1 (parsers de menciones, sanitizer, JWT round-trip, model-based RSVP, mutation coordination, generator health). Este change implementa los candidatos restantes de prioridad media y baja que no están cubiertos por `ci-pbt-gaps-implementation`.

## What Changes

- Implementar PBT para candidatos de prioridad alta restantes: `pickDirty`, `cn`, `generateRandomBarcode`, `currencyFormat` (client utils), `getUserFromToken` (client JWT decoder).
- Implementar PBT para candidatos de prioridad media: schemas Joi/Zod restantes (excluyendo stock/attendance ya cubiertos), time helpers de events, settings patch-display.
- Implementar PBT para candidatos de prioridad baja: `authSlice` reducer, `settingsSlice` setters.
- Mantener gate blocking, numRuns 100/1000, seed 42 en CI.
- NO reimplementar candidatos ya cubiertos por `ci-pbt-gaps-implementation` (sanitizePrismaMessage, parseMentions, extractMentionIds, canTransition model-based, getSafePagination).

## Capabilities

### New Capabilities

- `pbt-candidate-locations`: catálogo e implementación de ubicaciones para PBT en el repo (candidatos no cubiertos por ci-pbt-gaps-implementation).

### Modified Capabilities

_(ninguna)_

## Impact

- `apps/client/src/utils/`, `apps/client/src/lib/`, `apps/client/src/modules/products/utils/`, `apps/client/src/utils/jwt-decode.js`
- `apps/server/src/modules/*/schemas/` (excluyendo stock y attendance)
- `apps/server/src/modules/events/service.ts` (timeStrToDate, formatTime, validateEventModality)
- `apps/client/src/store/` (authSlice, settingsSlice)
- Archivos `*.properties.unit.test.*` nuevos.

## Non-goals

- NO reimplementar candidatos ya cubiertos por `ci-pbt-gaps-implementation` (sanitizePrismaMessage, parseMentions, extractMentionIds, getSafePagination, RSVP model-based, JWT round-trip/tamper/expiry, mutation coordination, generator health).
- NO implementar candidatos que requieran DB real (Prisma DB invariants) — esos van en un change separado.
- NO migrar a `@fast-check/vitest` ni fast-check 5.0 — esos son P2/P3.

## Riesgos

- Algunos candidatos (pickDirty, cn) pueden requerir mocks de dependencias (sessionStorage, twMerge) que complican la pureza.
- Schema PBT para 21+ archivos Joi puede ser tedioso; se puede usar un patrón genérico.

## Dependencias

- `ci-pbt-gaps-implementation` — este change implementa los candidatos NO cubiertos por ese change. Debe ejecutarse DESPUÉS de ci-pbt-gaps para evitar duplicación.
- `pbt-hardening` (archivado) — infraestructura base.
