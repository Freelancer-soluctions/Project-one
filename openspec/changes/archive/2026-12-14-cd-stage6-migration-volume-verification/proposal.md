# Change: cd-stage6-migration-volume-verification

## Why

Stage 6 requires verifying the expand-phase migration against production-volume data: measuring duration vs threshold, lock waits, schema diff, and running the post-migrate test suite. Today no volume infrastructure exists (no seed with millions of rows, no measurement, no lock-wait capture, no schema diff against a populated DB). The `db-migrations-stage4.md` §3 explicitly marks the masked/expand-contract upgrade as "pendiente de Stage 6". Without this change, migration performance and correctness under load are unverified.

## What Changes

- **Seed de volumen sintético (fase 1, sin datos de prod):** `scripts/ci/seed-volume-db.mjs` or SQL with `generate_series` (~30M rows ≈ 1 GB in seconds), `setseed(0.42)` for reproducibility, FK skew with `power(random(), k)`, **inherited NULLs** (non-uniform NULL distribution modeled, not uniform), Faker (Node) only where realistic values are needed. Runs in an ECS one-off task / dedicated job against a `volume-test` DB (not staging RDS directly — decide in decision 10).
- **Medición:** wall-clock of `prisma migrate deploy` vs configurable threshold (fail if > N s, default 300s); capture **lock waits** during migration: RDS param group with `log_lock_waits=on` + `deadlock_timeout` (C5) and queries of `pg_stat_activity` (`wait_event_type='Lock'`) + `pg_locks` join `pg_stat_activity` (blocking tree), dumped as artifact (excluding secrets); derived metrics (max lock wait, number of blocks).
- **Schema diff post-migrate:** `prisma migrate diff --from-migrations --to-schema-datamodel ... --exit-code` (reusar patrón de `scripts/ci/db-contract.mjs`, incluida `--shadow-database-url` desde `SHADOW_DATABASE_URL`; Prisma la exige con `--from-migrations`) against the volume-populated DB post-migration + clean `prisma migrate status`. The Prisma/npm commands run with `cwd=apps/server`. Note: exit code 2 (non-empty diff) must be treated as failure.
- **Suite post-migrate:** `test:integration` running against the volume-populated DB (not empty) — or a representative subset if full suite is too slow/expensive.
- **Report:** JSON + JUnit/artifact `migration-volume-report` and fail-closed gate.
- **Tooling decision:** Prisma native first (`migrate status`/`diff`, already in repo) for consistency; Atlas `migrate lint` (50+ analyzers, DS101-DS103 destructive, locking detection) only if locking lint at PR level is wanted (complementary to existing `migration-expand-guard`).

## Non-Goals (scope boundary)

- Executing `migrate deploy` in production (→ Stage 10).
- Contract phase (dropping old columns) (→ Stage 10).
- Masked data copy from production (→ C11, conditional).
- IaC/Terraform provisioning (→ C5).

## Impact

- Affected specs: none (`skip_specs: true` — operational measurement gate; contract lives in docs/ci-cd/stage-6-db-migrations.md and stage-6-deploy-staging-adjusted.md). The earlier `cd-staging-deploy` reference is retracted: no such capability exists.
- Affected code: `scripts/ci/seed-volume-db.mjs`, `scripts/ci/seed-volume-db.test.mjs`, `scripts/ci/migration-volume-verify.mjs`, `.github/workflows/deploy.yml` (new job or task one-off)
- Esfuerzo: **L** (large)
- Bloqueante para: none (depends on C3 + C9)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + environments.
- C3 (`cd-stage6-db-migrations-staging`) — expand phase + one-off task pattern + IAM delta.
- C5 (`cd-stage6-iac-terraform`) — RDS param group (`log_lock_waits`, `deadlock_timeout`), WAF/TLS (coordination, not implementation).
- C9 (`cd-stage6-deployment-smoke`) — smoke green before volume verification.
- C11 (`cd-stage6-masked-data-copy`) — context only: C11's decision record (a document, not this change) is the single source of truth for synthetic-vs-masked. C10 does not block on C11; it consumes the decision record. If C11 is archived as no-op, C10 still runs with the synthetic decision.
- AWS hitos 7.x (RDS provisioned).

## Risks

- Seed generation could be slow if not using SQL `generate_series` (must stay in SQL, not ORM).
- Lock-wait capture requires RDS param group changes (C5 coordination).
- Volume DB storage costs (millions of rows).
- Full `test:integration` against volume DB may be too slow/expensive.

## Decisions

- **Synthetic vs masked:** declare synthetic as single source (archive C11 as no-op) unless PII review mandates masked copy.
- **Prisma native vs Atlas lint:** Prisma native first (consistency with stack); Atlas only if locking lint at PR level is wanted.
- **Threshold default:** 300 seconds (configurable via `MIGRATION_DURATION_THRESHOLD_SEC`).
- **Trigger mode:** deploy-staging post-deploy (feeding the aggregator) + optional schedule/`workflow_dispatch`.
- **Target tables:** all models with significant row counts (document in task 1.1).
- **Idempotency:** TRUNCATE + re-seed (guard against re-running on non-empty DB).

## skip_specs

This change is operational (scripts + workflow + measurement). `skip_specs: true` with rationale: migration volume verification is a measurement gate, not a behavioral spec change. (The earlier "affected spec `cd-staging-deploy`" claim is retracted: no such capability exists.) Contract lives in `docs/ci-cd/stage-6-db-migrations.md` and `stage-6-deploy-staging-adjusted.md`.

## Blocking from day 1

- Aggregator `stage6-testing-complete` (created in C9) must include `migration-volume-verify` as a required dependency (no skips authorized).
- Binding to ruleset 21227644 as required check (manual owner action, out-of-repo).
- Negative test: migration exceeding threshold must fail the gate.
- Seed must be deterministic (`setseed`) for reproducible measurements.
