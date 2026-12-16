# Design: cd-stage6-db-migrations-staging

## ADR-1: Expand/contract pattern

**Decision:** Migrations use expand/contract (Parallel Change). Expand phase adds columns/tables (backward-compatible). Contract phase removes old columns in a later release.

**Rationale:** Zero-downtime deployments require backward-compatible schema changes. Destructive changes in a single migration would break running code.

## ADR-2: Fail-closed migration

**Decision:** `prisma migrate deploy` must exit 0 against a clean test DB in CI. Any failure aborts the deploy.

**Rationale:** A failed migration must not leave the system in a partial state. Fail-closed prevents silent data corruption.

## ADR-3: ECS one-off task pattern

**Decision:** Migrations run as an ECS one-off task (same pattern as C3) with `DATABASE_URL` via Secrets Manager, `ecs:RunTask`/`DescribeTasks`/`StopTask` + scoped `iam:PassRole`.

**Rationale:** Reuses existing IAM patterns. One-off task is isolated from the main service.

## ADR-4: `prisma migrate diff --exit-code`

**Decision:** The drift check runs in **CI**, not inside `deploy-staging`: `db-contract` (PR, pre-build) fails on drift between migrations and `schema.prisma` (exit 2), and `migration-volume.yml` re-checks `migrate diff --exit-code` against a populated DB weekly.

**Rationale:** Catches drift before the image is built, without a second long step inside the deploy window. `deploy-staging` already fails closed on the migration exit code; the post-deploy verify (`deploy-digest-verify.mjs`) covers the image, not the schema.

**Note (2026-12-13):** the original wording said "after migration, run `prisma diff`". No such step exists in `deploy-staging`; the check lives where the drift can still be fixed (CI), which is what the code does.

## Threat Model

| Threat                                 | Mitigation                                        |
| -------------------------------------- | ------------------------------------------------- |
| Migration applied against stale schema | `migrate status` pre-check; fail-closed abort     |
| Long-running migration exceeds window  | Rollback to app-only (schema backward-compatible) |
| Migration drift between environments   | `prisma diff --exit-code` in CI                   |

## Rollback Plan

- Revert migration file; expand/contract ensures app rollback is safe (schema backward-compatible).
- No data loss (expand adds, doesn't remove).
