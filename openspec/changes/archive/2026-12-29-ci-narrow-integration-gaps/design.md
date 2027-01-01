# Design

## Context

La capa de integración estrecha tiene infraestructura sólida (Testcontainers, config dedicada, CI job blocking, globalSetup) pero solo un test (warehouse DAO). Los 40+ modelos con FK `createdBy` son inaccesibles sin seed data. No hay aislamiento entre tests (fileParallelism paralelo, deleteMany manual). No hay tests de concurrencia ni audit/FK/soft-delete. La investigación identificó 4 gaps P1 que son accionables y de alto impacto para un ERP.

## Goals / Non-Goals

**Goals:**

- Seed de datos de referencia en globalSetup para desbloquear tests contra modelos con FK
- Factories para entidades por test
- Aislamiento: fileParallelism false + TRUNCATE RESTART IDENTITY CASCADE
- Tests de concurrencia: stock oversell, P2002 races, double-approval
- Tests de audit/FK/soft-delete: audit trail, P2003, state machine

**Non-Goals:**

- Gaps P2/P3 (JUnit/flaky, coverage, pre-pull, TIA, local reuse, pool limits, multi-container, OpenAPI, Testcontainers Cloud)
- Per-worker DBs (solo documentar el patrón)
- Narrow tests para todos los 27 DAOs (solo los de mayor riesgo)

## Decisions

### D1: Seed strategy — run prisma/seed.ts in globalSetup

**Decisión:** Ejecutar `prisma/seed.ts` en globalSetup después de `migrate deploy`, reutilizando los datos de referencia de producción (roles, users, eventTypes).

**Alternativas:** (a) Factories manuales por test (más control pero duplica lógica de seed), (b) Seed mínimo inline (menos overhead pero diverge de producción). Reutilizar `prisma/seed.ts` garantiza paridad con producción.

**Razón:** El seed ya existe y es idempotente. Ejecutarlo una vez en globalSetup es más rápido que crear factories para cada modelo. Las factories solo se usan para entidades por test.

### D2: Isolation — TRUNCATE + fileParallelism: false

**Decisión:** Desactivar `fileParallelism` en la config narrow y agregar un helper `resetTables()` que ejecuta `TRUNCATE ... RESTART IDENTITY CASCADE` en `beforeEach` de cada test.

**Alternativas:** (a) Per-worker DBs (más aislamiento pero complejo, diferido), (b) Transaction rollback por test (más rápido pero Prisma no soporta savepoints nativos fácilmente). TRUNCATE es el patrón estándar de la comunidad (zenn.dev pattern).

**Razón:** Simple, efectivo, y suficiente para el tamaño actual del suite. Per-worker DBs se documentan para cuando el suite crezca.

### D3: Concurrency tests — Promise.allSettled pattern

**Decisión:** Usar `Promise.allSettled` con N llamadas concurrentes al DAO, verificando conteos exactos de éxito/fallo y estado final de la DB.

**Alternativas:** (a) `fc.scheduler` de fast-check (más exhaustivo pero complejo), (b) Tests secuenciales (no detectan races). `Promise.allSettled` es simple y directo.

**Razón:** Detecta races reales contra PostgreSQL. El patrón `Promise.allSettled` + conteos exactos es el estándar para tests de concurrencia.

### D4: Audit/FK tests — real PostgreSQL constraints

**Decisión:** Ejecutar operaciones inválidas (FK inexistente, soft-delete de entidad inexistente) contra PostgreSQL real para verificar que Prisma produce los errores esperados (P2003, etc.).

**Alternativas:** (a) Mockear Prisma (no detecta constraints reales), (b) Usar SQLite (semántica diferente). PostgreSQL real es el único que valida constraints reales.

**Razón:** El valor de narrow integration es precisamente verificar constraints reales. Mockear invalidaría el propósito.

## Risks / Trade-offs

- [Seed puede ralentizar globalSetup] → Usar seed mínimo (roles + admin + eventTypes). Medir tiempo; si >30s, optimizar.
- [TRUNCATE puede ser lento para tablas grandes] → Lista explícita de tablas (no TRUNCATE ALL). Solo tablas con datos de test.
- [Tests de concurrencia pueden ser flaky] → Pin `connection_limit=5` en la URL de test para determinismo. Retry=1 en CI como safety net.
- [Soft-delete state machine puede variar por módulo] → Parametrizar por módulo (events primero, otros después).

## Migration Plan

1. Actualizar globalSetup para ejecutar seed (S)
2. Crear factories.ts (S)
3. Actualizar vitest.narrow.config.ts (fileParallelism: false) (S)
4. Crear helper resetTables (S)
5. Crear narrow tests: stock oversell (M), P2002 races (M), audit/FK (M), soft-delete (M)
6. Actualizar docs §4.2.1 (S)

No DB changes. No breaking changes. All additive.

## Open Questions

- ¿El seed.ts es idempotente? Si no, necesita adaptación para globalSetup.
- ¿Cuánto tiempo agrega el seed al globalSetup? Necesita medición.
- ¿Los tests de concurrencia requieren `connection_limit` específico? Depende del pool de Prisma.
