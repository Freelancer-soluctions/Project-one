# Change: cd-stage6-db-migrations-staging

## Why

The expand phase of Stage 6 (Prisma migrations compatible with current code) does not run against the staging database: `prisma migrate deploy` only runs against the ephemeral Postgres in the `docker-build` job. Without this, schema changes are not validated in a real environment before production.

## What Changes

- Run `prisma migrate deploy` against the staging DB in the deploy flow, **before** `update-service`.
- Resolve the execution point (task 7.3): prefer **ECS one-off task** (avoids unstable GitHub runner IPs whitelisting in RDS SG).
- Apply **expand-only** policy (only changes compatible with current code; new schema alongside old); contract deferred to Stage 10.
- Add a guard against destructive migrations: fail if a PR migration includes `DROP`/`RENAME`/`TRUNCATE` without an explicit expand flag. Override is maintainer-gated (label/CODEOWNERS), not author-settable.
- Document the expand-only policy in `docs/ci-cd/db-migrations-stage4.md` (§3) or a dedicated stage-6 doc.
- Cross-reference parent task 7.3 in `cd-aws-deploy-pipeline` (mark with pointer when implemented).
- Reconcile with `cd-rollback` reversibility semantics (expand-only = app rollback first, migration-down only for destructive changes).

## Non-Goals (scope boundary)

- Contract phase (dropping old columns) → Stage 10 (`cd-stage10-contract-migrations`).
- Production `migrate deploy` → Stage 10 (expand migrations only in staging for now).
- IaC/Terraform for RDS (→ C5 `cd-stage6-iac-terraform`).

## skip_specs

No capability spec named `cd-staging-deploy` or `cd-rollback` exists under `openspec/specs/`: Stage 6 lives as
workflow + docs. The behavioral contract of this change is documented in `docs/ci-cd/stage-6-db-migrations.md`
(ordering, expand-only policy, guard, IAM, rollback semantics) and enforced by `scripts/ci/migration-expand-guard.mjs`
with tests. Inventing a capability just to hold the delta would duplicate that contract without adding traceability.

## Impact

- Affected specs: none (workflow/operational change; see `skip_specs`)
- Affected code: `.github/workflows/deploy.yml` (`deploy-staging`), `.github/workflows/ci.yml` (`db-contract`),
  `scripts/ci/migration-expand-guard.mjs` (+ tests), `apps/server/Dockerfile` (comment only), docs §1–§5
- Esfuerzo: **M** (medium)
- Bloqueante para: fase de datos de Stage 6

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow must be enabled.
- AWS hito 7.2: RDS provisioned (task 7.2 in `cd-aws-deploy-pipeline`).
- IAM: OIDC role needs `ecs:RunTask`, `ecs:DescribeTasks`, `ecs:StopTask`, and scoped `iam:PassRole` on task/execution roles.
- Network: subnet IDs and migrate-task SG for `run-task --network-configuration`.
- Parent change: `cd-aws-deploy-pipeline` tasks 7.2 and 7.3.

## Risks

- Migration applied against a non-empty staging DB with stale schema → fail-closed aborts deploy (mitigate with `migrate status` pre-check).
- Long-running migration exceeds deploy window → rollback to app-only (schema is backward-compatible via expand/contract).
- Migration drift between environments → caught by `prisma diff --exit-code` in CI.

## Decisions

- **Expand/contract only**: no destructive changes in a single migration; contract phase deferred to a later release.
- **Fail-closed**: any migration error aborts the deploy; no partial apply.
- **Staging-first**: migrations run in staging before production; production deploy consumes the same migration set.

## Blocking from day 1

- `prisma migrate deploy` must exit 0 against a clean test DB in CI.
- `prisma diff --exit-code` must report no drift.
- Negative test: a failing migration must abort the deploy (fail-closed).
