# Migraciones y contrato de BD — Stage 4

Caja de §23.3: **DB vacía (migrate deploy + `prisma diff --exit-code`) + suite post-migrate**, más la
recolección de cobertura de integración. Change: `db-contract-testing-update`.

## 1. Contrato schema ↔ migraciones (pre-build, PR)

El job `db-contract` (PRE-BUILD, solo `pull_request`, server) ejecuta
`npm run db:contract --workspace=apps/server` → `scripts/ci/db-contract.mjs`:

```bash
prisma migrate diff \
  --from-migrations ./prisma/migrations \
  --to-schema-datamodel ./prisma/schema.prisma \
  --shadow-database-url "$SHADOW_DATABASE_URL" \
  --exit-code
```

- `0` = migraciones y `schema.prisma` en sync.
- `2` = **drift**: hay cambios de schema sin migración; el job falla y exige `npm run prisma-migration`.
- `1` = error de ejecución (shadow DB ausente, credenciales, schema inválido).

La shadow DB la crea el propio job (`CREATE DATABASE shadow_db`) en el service PostgreSQL. Este gate se
mantiene **pre-build** porque no necesita la imagen: solo Prisma CLI + schema. No se duplica en Stage 4.

## 2. Migraciones en Stage 4 (`test-integration`)

El job `test-integration` (source-level, PostgreSQL 16 como service) reproduce la caja de Stage 4:

1. `prisma migrate deploy` sobre una BD **vacía** (el service arranca sin esquema).
2. `vitest` ejecuta la suite de integración; `tests/setupGlobal.ts` siembra la BD de forma idempotente
   antes de los tests.
3. La suite post-migrate valida el comportamiento real contra el esquema migrado (no `db push`, no mocks).

Si una migración no aplica en limpio, el paso 1 falla antes de los tests. Si el esquema migrado no soporta la
suite, falla el paso 2.

## 3. Upgrade enmascarado → Stage 6

El **upgrade desde una versión anterior con datos** (migración enmascarada/expand-contract sobre una copia
de producción) NO se ejecuta en Stage 4: va a **Stage 6** (staging), donde existen datos y volumen reales.
Stage 4 solo prueba la ruta "BD vacía → esquema actual → suite".

En Stage 6 el `prisma migrate deploy` corre en un task one-off **antes** de `update-service`, así que la
migración debe ser **expand-only** (aditiva: crear tablas/columnas/índices; nunca `DROP`/`RENAME`/`TRUNCATE`).
El job `db-contract` bloquea el PR si detecta una operación destructiva
(`scripts/ci/migration-expand-guard.mjs`); el override es la label `expand-approved` aplicada por un
mantenedor. Política completa, orden del deploy e IAM: `docs/ci-cd/stage-6-db-migrations.md`.
La fase contract y producción son Stage 10 (`cd-stage10-contract-migrations`).

## 4. Cobertura de integración (recolección + thresholds)

El mismo job recolecta cobertura de la suite de integración para Sonar y hace cumplir los thresholds declarados:

- **Script**: `npm run test:coverage:integration --workspace=apps/server`
  (`vitest run --config vitest.integration-coverage.config.ts`).
- **Config dedicada** (`apps/server/vitest.integration-coverage.config.ts`): incluye solo
  `tests/integration/**/*.integration.test.{js,ts}`, `reportsDirectory` separado
  `apps/server/tests/coverage-integration/`, reporter **lcov**, sin thresholds unitarios en el config; los
  thresholds de integración viven en `.coverage-policy.json` (`thresholds.server.integration`) y son
  conservadores (cambio `ci-coverage-enforcement-improvements`).
- **Semántica TIA**: solo se recolecta cuando `scope=full` (merge queue, `ci:full-suite`, shared o fallback
  D7). En `scope=changed` se ejecuta el diff-scoped sin cobertura y el artifact no se genera (warn
  esperado, no fallo).
- **Artefacto consumidor** (`ci-stage4-sonar-quality-gate`):
  - nombre: `coverage-integration-server`;
  - path: `apps/server/tests/coverage-integration/`;
  - formato: `lcov.info` (+ HTML opcional si se añade reporter);
  - subida con `if: always()` y `if-no-files-found: warn`;
  - retención 30 días (≤400, misma política que `ci-test-evidence`).
- **Guard**: `check-coverage.mjs --type integration` exige que el reporte exista, tenga `total` y al menos
  un fichero, y además hace cumplir el conjunto `thresholds.server.integration` del policy (blocking, sin
  `|| true`). Si el policy no declara thresholds de integración, permanece presence-only.

## 5. Wiring

`test-integration` ya está en `needs` de `postbuild-tests-complete`; no se añade un job nuevo. El artifact
de cobertura es aditivo y no cambia el veredicto del agregador.
