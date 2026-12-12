# Change: cd-stage6-migration-volume-verification

## Tasks

### 1. Seed de volumen sintético

- [ ] 1.1 Create `scripts/ci/seed-volume-db.mjs` (testable module) using `generate_series` (~30M rows), `setseed(0.42)` for reproducibility, FK skew with `power(random(), k)`, inherited NULLs (non-uniform distribution), Faker (Node) only where realistic values are needed.
- [ ] 1.2 Document target tables and row counts per table (all models with significant row counts).
- [ ] 1.3 Document parent cardinality (FK skew) and idempotency guard (TRUNCATE + re-seed, guard against re-running on non-empty DB).
- [ ] 1.4 Create `scripts/ci/seed-volume-db.test.mjs` with unit tests (mock DB, verify row counts, reproducibility).
- [ ] 1.5 Ensure seed runs in ECS one-off task / dedicated job against `volume-test` DB (not staging RDS directly — decide in decision 10).
- [ ] 1.6 Verify seed completes within acceptable time (< 5 min for 30M rows with `generate_series`).

### 2. Medición de migración

- [ ] 2.1 Create `scripts/ci/migration-volume-verify.mjs` (testable module) that runs `prisma migrate deploy` against the volume-populated DB and measures wall-clock duration.
- [ ] 2.2 Implement threshold check: fail if duration > configurable N seconds (env var `MIGRATION_DURATION_THRESHOLD_SEC`, default 300s, fail-closed).
- [ ] 2.3 Implement lock-wait capture: query `pg_stat_activity` (`wait_event_type='Lock'`) + `pg_locks` join `pg_stat_activity` (blocking tree) during migration; dump as artifact (excluding secrets).
- [ ] 2.4 Implement schema diff post-migrate: `prisma migrate diff --from-migrations --to-schema-datamodel ... --exit-code` against volume-populated DB (exit 2 = non-empty diff → failure).
- [ ] 2.5 Implement `prisma migrate status` clean check post-migrate.
- [ ] 2.6 Implement suite post-migrate: run representative subset of `test:integration` against volume-populated DB (not full suite — too slow/expensive).
- [ ] 2.7 Output structured JSON report + JUnit/artifact `migration-volume-report`; exit code 0 = pass, 1 = fail.

### 3. RDS param group (C5 coordination)

- [ ] 3.1 Coordinate with C5: ensure RDS param group has `log_lock_waits=on` and `deadlock_timeout` configured.
- [ ] 3.2 Verify lock-wait logs are captured during a test migration run.

### 4. Wiring in CI (blocking from day 1)

- [ ] 4.1 Add migration-volume-verify job/step in CI (schedule or `workflow_dispatch`, not per-PR — too expensive).
- [ ] 4.2 Wire into `stage6-testing-complete` aggregator (no skips authorized).
- [ ] 4.3 Bind `stage6-testing-complete` to ruleset 21227644 as required check (manual owner action, out-of-repo).
- [ ] 4.4 Negative test: migration exceeding threshold must fail the gate.
- [ ] 4.5 Negative test: lock waits captured in artifact.

### 5. Documentation

- [ ] 5.1 Document seed strategy (synthetic vs masked) in `docs/ci-cd/stage-6-db-migrations.md`.
- [ ] 5.2 Document measurement methodology (duration, lock waits, schema diff, post-migrate suite).
- [ ] 5.3 Document tooling decision (Prisma native vs Atlas lint) in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.
- [ ] 5.4 Cross-reference C11 decision record as single source of truth for synthetic-vs-masked.

### 6. Verification

- [ ] 6.1 Run `openspec validate cd-stage6-migration-volume-verification --strict` and confirm no errors.
- [ ] 6.2 Run unit tests for `seed-volume-db.mjs` and `migration-volume-verify.mjs` and confirm green.
- [ ] 6.3 Run migration-volume-verify against a volume-populated DB and confirm green.
- [ ] 6.4 Negative test: migration exceeding threshold fails; lock waits captured.
