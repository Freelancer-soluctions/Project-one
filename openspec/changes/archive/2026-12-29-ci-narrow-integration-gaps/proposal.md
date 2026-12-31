# Proposal

## Why

La capa de integración estrecha (Stage 2, source-level) tiene un único test (`warehouse-dao.narrow.integration.test.ts`) que funciona porque `warehouse` es uno de los pocos modelos sin FK `createdBy`. Los 40+ modelos restantes tienen `createdBy Int @relation(... users ...)`, lo que bloquea la creación de narrow tests para stock, products, employees, sales, etc. Además, no hay estrategia de aislamiento entre tests (fileParallelism no desactivado, deleteMany manual), no hay tests de concurrencia/invariantes (el mayor valor de narrow integration), y no hay tests de audit trail ni FK enforcement. La investigación contra el estado del arte (Testcontainers, Prisma testing series, Fowler) identificó 4 gaps P1 que son accionables y de alto impacto.

## What Changes

- **Seed/factory layer**: Ejecutar `prisma/seed.ts` en globalSetup para datos de referencia (roles, users, eventTypes) + factories para entidades por test.
- **Estrategia de aislamiento**: Desactivar `fileParallelism`, agregar TRUNCATE RESTART IDENTITY CASCADE en beforeEach, documentar patrón per-worker DB para futuro.
- **Tests de concurrencia/invariantes**: Stock oversell (20 concurrent exits para 5 units → exactamente 5 succeed), P2002 races (duplicate invoiceNumber), double-approval de vacaciones.
- **Tests de audit/FK/soft-delete**: Audit trail (createdBy/updatedOn persistencia), FK enforcement (P2003), soft-delete state machine (not-found/already-deleted/deleted).

## Capabilities

### New Capabilities

- `ci-narrow-seed-factory`: seed de datos de referencia y factories para narrow integration tests.
- `ci-narrow-isolation`: estrategia de aislamiento entre tests (fileParallelism, TRUNCATE, per-worker DB).
- `ci-narrow-concurrency`: tests de concurrencia e invariantes a nivel de DAO/DB.
- `ci-narrow-audit-fk`: tests de audit trail, FK enforcement y soft-delete state machine.

### Modified Capabilities

_(ninguna)_

## Impact

- `apps/server/tests/narrow/globalSetup.ts` — agregar seed + TRUNCATE helper
- `apps/server/vitest.narrow.config.ts` — agregar `fileParallelism: false`
- `apps/server/tests/narrow/factories.ts` — nuevo archivo de factories
- `apps/server/src/modules/*/dao.ts` — SUTs para narrow tests
- Nuevos archivos `*.narrow.integration.test.ts` para stock, audit, concurrency
- `docs/quality/testing-architecture.md` §4.2.1 — actualizar con patrones

## Non-goals

- NO implementar gaps P2/P3 (JUnit/flaky wiring, coverage, image pre-pull, TIA, local reuse, pool limits, multi-container, OpenAPI validation, Testcontainers Cloud).
- NO migrar a per-worker DBs (solo preparar el patrón, implementar cuando el suite crezca).
- NO agregar narrow tests para todos los 27 DAOs (solo los de mayor riesgo: stock, audit, concurrency).

## Riesgos

- Seed de datos de referencia puede ralentizar globalSetup; mitigar con seed mínimo (solo roles + admin user + eventTypes).
- TRUNCATE RESTART IDENTITY CASCADE puede ser lento para tablas grandes; mitigar con lista explícita de tablas a truncar.
- Tests de concurrencia pueden ser flaky si el pool de conexiones es insuficiente; pin `connection_limit` bajo para determinismo.

## Dependencias

- `ci-stage2-narrow-integration` (archivado) — infraestructura base (config, globalSetup, CI job).
- `erp-domain-invariants` skill — define las invariantes de concurrencia y audit que estos tests verifican.
