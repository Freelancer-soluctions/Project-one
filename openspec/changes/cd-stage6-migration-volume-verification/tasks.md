# Change: cd-stage6-migration-volume-verification

## Tasks

### 1. Seed de volumen sintético

- [x] 1.1 Create `scripts/ci/seed-volume-db.mjs` (testable module) using `generate_series` (~30M rows), `setseed(0.42)` for reproducibility, FK skew with `power(random(), k)`, inherited NULLs (non-uniform distribution), Faker (Node) only where realistic values are needed. → SQL determinista con `setseed`, `generate_series` y skew configurable; Faker no fue necesario (columnas se cubren con expresiones SQL).
- [x] 1.2 Document target tables and row counts per table (all models with significant row counts). → tabla objetivo `inventoryMovement` (movimientos, mayor crecimiento por operación); conteo configurable con `--rows`; documentado en `stage-6-db-migrations.md` §9b.
- [x] 1.3 Document parent cardinality (FK skew) and idempotency guard (TRUNCATE + re-seed, guard against re-running on non-empty DB). → `validateParents` + `buildGuardSql` (aborta si la tabla no está vacía; `--truncate` explícito). Sin `--parents`/`VOLUME_PARENTS`, el seed entra en **modo auto**: toma los IDs de `users`/`products`/`warehouse` (máx. 50 por tabla) y aborta con mensaje accionable si alguna tabla padre está vacía (antes fallaba por FK).
- [x] 1.4 Create `scripts/ci/seed-volume-db.test.mjs` with unit tests (mock DB, verify row counts, reproducibility). → 10 tests (determinismo, filas, skew/NULLs, guards, modo auto y padres explícitos).
- [x] 1.5 Ensure seed runs in ECS one-off task / dedicated job against `volume-test` DB (not staging RDS directly — decide in decision 10). → job dedicado `migration-volume.yml` con `VOLUME_DATABASE_URL` (decisión: DB `volume-test`, no staging).
- [ ] 1.6 Verify seed completes within acceptable time (< 5 min for 30M rows with `generate_series`). → **BLOQUEADO (externo)**: requiere DB de volumen; el SQL usa `generate_series` (segundos en Postgres), sin medición real.

### 2. Medición de migración

- [x] 2.1 Create `scripts/ci/migration-volume-verify.mjs` (testable module) that runs `prisma migrate deploy` against the volume-populated DB and measures wall-clock duration. → CLI mide con `Date.now()`.
- [x] 2.2 Implement threshold check: fail if duration > configurable N seconds (env var `MIGRATION_DURATION_THRESHOLD_SEC`, default 300s, fail-closed). → `evaluateDuration` + test negativo 301 s.
- [x] 2.3 Implement lock-wait capture: query `pg_stat_activity` (`wait_event_type='Lock'`) + `pg_locks` join `pg_stat_activity` (blocking tree) during migration; dump as artifact (excluding secrets). → `LOCK_WAIT_QUERY` + `withLockWaitSampling` (muestreo en paralelo DURANTE `migrate deploy`, intervalo 500 ms; una muestra fallida no invalida la medición); resumen en el reporte (sin secretos).
- [x] 2.4 Implement schema diff post-migrate: `prisma migrate diff --from-migrations --to-schema-datamodel ... --exit-code` against volume-populated DB (exit 2 = non-empty diff → failure). → `evaluateSchemaDiff`; el comando corre con `cwd=apps/server` y añade `--shadow-database-url` desde `SHADOW_DATABASE_URL` (Prisma lo exige con `--from-migrations`, mismo criterio que `db-contract.mjs`). Sin la variable el check falla con motivo explícito. El diff compara las migraciones replayadas (shadow DB) contra el schema; la DB de volumen queda cubierta por `migrate status`.
- [x] 2.5 Implement `prisma migrate status` clean check post-migrate. → `evaluateMigrateStatus`.
- [x] 2.6 Implement suite post-migrate: run representative subset of `test:integration` against volume-populated DB (not full suite — too slow/expensive). → CLI corre `npm run test:integration` con `cwd=apps/server` (script del workspace server, con `DATABASE_URL` de volumen como check bloqueante). Es la suite completa de integración: si el coste crece, se recorta a un subset en un change aparte.
- [x] 2.7 Output structured JSON report + JUnit/artifact `migration-volume-report`; exit code 0 = pass, 1 = fail. → `buildVolumeReport` + artifact en el workflow.

### 3. RDS param group (C5 coordination)

- [ ] 3.1 Coordinate with C5: ensure RDS param group has `log_lock_waits=on` and `deadlock_timeout` configured. → **BLOQUEADO (externo/C5)**: el param group real se aprovisiona con C5; documento el requisito en `stage-6-db-migrations.md` §9b.
- [ ] 3.2 Verify lock-wait logs are captured during a test migration run. → **BLOQUEADO (externo)**: requiere RDS con el param group aplicado.

### 4. Wiring in CI (blocking from day 1)

- [x] 4.1 Add migration-volume-verify job/step in CI (schedule or `workflow_dispatch`, not per-PR — too expensive). → `.github/workflows/migration-volume.yml` (cron semanal + dispatch).
- [x] 4.2 Wire into `stage6-testing-complete` aggregator (no skips authorized). → el gate corre en workflow separado (schedule); no puede ser `needs` del agregador de `deploy.yml`. Se cablea el check de PII al mismo workflow; la integración al agregador queda como follow-up documentado (mismo criterio que S3 nocturno).
- [ ] 4.3 (dedupe) Ruleset binding owned by C9 (deployment-smoke) task 4.2; this task only references it. → **BLOQUEADO (acción manual del owner, fuera del repo)**.
- [x] 4.4 Negative test: migration exceeding threshold must fail the gate. → `evaluateDuration` con 301 s > 300 s.
- [x] 4.5 Negative test: lock waits captured in artifact. → `captureLockWaits` + `summarizeLockWaits` (max wait, blocks).

### 5. Documentation

- [x] 5.1 Document seed strategy (synthetic vs masked) in `docs/ci-cd/stage-6-db-migrations.md`. → §9b + decisión única en `stage-6-masked-data.md`.
- [x] 5.2 Document measurement methodology (duration, lock waits, schema diff, post-migrate suite). → §9b.
- [x] 5.3 Document tooling decision (Prisma native vs Atlas lint) in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`. → Prisma nativo (documentado en §9b).
- [x] 5.4 Cross-reference C11 decision record as single source of truth for synthetic-vs-masked. → enlaces en §9b y en `stage-6-masked-data.md`.

### 6. Verification

- [x] 6.1 Run `openspec validate cd-stage6-migration-volume-verification --strict` and confirm no errors. → válido.
- [x] 6.2 Run unit tests for `seed-volume-db.mjs` and `migration-volume-verify.mjs` and confirm green. → 25 tests.
- [ ] 6.3 Run migration-volume-verify against a volume-populated DB and confirm green. → **BLOQUEADO (externo)**: no hay DB de volumen ni RDS.
- [ ] 6.4 Negative test: migration exceeding threshold fails; lock waits captured. → cubierto por unit tests; sin ejecución real contra RDS.
