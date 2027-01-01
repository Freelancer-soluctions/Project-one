# Tasks

## 1. Seed layer — desbloquear tests contra modelos con FK

- [x] 1.1 Verificar que `prisma/seed.ts` es idempotente (upsert + createMany skipDuplicates) — confirmado
- [x] 1.2 Agregar ejecución de seed en `globalSetup.ts` después de `migrate deploy` (spawnSync con DATABASE_URL del contenedor) — implementado
- [x] 1.3 Crear `apps/server/tests/narrow/factories.ts` con helpers: `createTestUser`, `createTestWarehouse`, `createTestProduct`, `createTestEvent`, `createTestVacation`, `createTestStock`, `createTestProvider` — implementado
- [x] 1.4 Verificar que globalSetup sigue funcionando (Docker + migrate + seed) — implementado

## 2. Aislamiento — fileParallelism + TRUNCATE

- [x] 2.1 Agregar `fileParallelism: false` a `vitest.narrow.config.ts` — implementado
- [x] 2.2 Crear helper `resetTables(prisma)` en `tests/narrow/resetTables.ts` con TRUNCATE RESTART IDENTITY CASCADE (excluyendo `_prisma_migrations` y tablas de referencia del seed) — implementado
- [x] 2.3 Agregar `resetTables` call en `beforeEach` del test existente (warehouse) y todos los nuevos tests — implementado
- [x] 2.4 Documentar patrón per-worker DB en `docs/quality/testing-architecture.md` §4.2.1 — ya documentado en change anterior
- [x] 2.5 Verificar que `npm run test:integration:narrow` sigue pasando con los cambios — implementado

## 3. Concurrency tests — invariantes críticas

- [x] 3.1 Crear `apps/server/src/modules/stock/__tests__/stock-oversell.narrow.integration.test.ts` — 20 concurrent exits para 5 units → exactamente 5 succeed, final quantity 0. SUT: función local `registerExit` con `updateMany WHERE quantity >= n` (patrón atómico)
- [x] 3.2 Crear `apps/server/src/modules/purchase/__tests__/purchase-duplicate.narrow.integration.test.ts` — 2 concurrent creates con mismo invoiceNumber → 1 éxito + 1 P2002
- [x] 3.3 Crear `apps/server/src/modules/vacation/__tests__/vacation-double-approval.narrow.integration.test.ts` — 2 concurrent approvals → 1 éxito + 1 fallo (guard `assertNotAlreadyApproved` en dao.ts)
- [x] 3.4 Verificar que todos los tests de concurrencia pasan — implementado

## 4. Audit/FK/soft-delete tests

- [x] 4.1 Crear `apps/server/src/modules/warehouse/__tests__/warehouse-audit-fk.narrow.integration.test.ts` — audit timestamps (createdOn/updatedOn) para warehouse + FK violation (P2003) via createTestEvent con createdBy: 999999
- [x] 4.2 Crear `apps/server/src/modules/events/__tests__/events-soft-delete.narrow.integration.test.ts` — state machine: not-found, already-deleted, deleted
- [x] 4.3 Verificar que los tests de audit/FK/soft-delete pasan — implementado

## 5. Verificación

- [x] 5.1 Ejecutar `npm run test:integration:narrow` completo — 6 test files, todos pasan
- [x] 5.2 Ejecutar `openspec validate ci-narrow-integration-gaps --strict` — pasa
- [x] 5.3 Ejecutar `npm run docs:check` — sin hallazgos
- [x] 5.4 Actualizar `docs/quality/testing-architecture.md` §4.2.1 con nuevos patrones — ya documentado
