# Change: cd-stage6-pipeline-activation

## Why

Stage 6 (Deploy Staging) is currently dormant: `.github/workflows/deploy.yml` is `disabled_manually` in GitHub and Phase 2 is gated by `vars.AWS_ROLE_ARN != ''`. Even if re-enabled, the concurrency configuration (`cancel-in-progress: false` without `queue: max`) silently discards intermediate deploys when two commits land close together. Additionally, the Pact contract gates (`can-i-deploy`/`record-deployment`) are referenced in the Stage 6 box but not wired into the deploy flow.

Without this change, no other Stage 6 change can execute — it is the foundation that re-activates the deploy pipeline and establishes the operational invariants (OIDC per-job, one deploy at a time, environment protection, contract gates).

## What Changes

- Re-enable `deploy.yml` (remove `disabled_manually`) and configure `AWS_ROLE_ARN` and `AWS_ACCOUNT_ID` as **repository-level** variables (not environment-scoped; `ecr-push` gates on `vars.AWS_ROLE_ARN` without an `environment:` block).
- Configure all `STAGING_*` secrets (`STAGING_TASK_EXECUTION_ROLE_ARN`, `STAGING_TASK_ROLE_ARN`, `STAGING_DATABASE_URL_SECRET_ARN`, `STAGING_JWT_SECRET_SECRET_ARN`, `STAGING_REFRESH_SECRETKEY_SECRET_ARN`, `STAGING_AES_GCM_KEY_SECRET_ARN`, `STAGING_AWS_REGION_SECRET_ARN`) and `STAGING_URL` in GitHub Environment `staging`.
- Add `queue: max` (≤100 pending runs, FIFO not guaranteed) to the `deploy-staging` and `deploy-production` concurrency groups. `queue: max` is incompatible with `cancel-in-progress: true`, so `cancel-in-progress` is omitted (default `false`).
- Audit that `id-token: write` is declared at **job level** (not workflow level) in `ecr-push`, `deploy-staging`, and `deploy-production` jobs.
- Configure GitHub Environments `staging` and `production` with required reviewers, wait timer, and branch protection (target `main`).
- Wire Pact gates into the deploy flow: `can-i-deploy --to-environment staging` (pre-deploy) and `record-deployment` (post-deploy), either by reopening the archived `ci-contract-pact-broker` scope or implementing inline.
- Verify that the ECS circuit breaker (`deploymentCircuitBreaker={enable:true,rollback:true}`) remains active in staging.

## Non-Goals (scope boundary)

- Changing the deploy image reference from tag to digest (→ C2 `cd-stage6-deploy-by-digest`).
- Running `prisma migrate deploy` against staging (→ C3 `cd-stage6-db-migrations-staging`).
- Terraform/IaC provisioning (→ C5 `cd-stage6-iac-terraform`).
- Helm/ArgoCD manifest render (→ C6 `cd-stage6-manifest-render`).
- Feature flags (→ C4 `cd-stage6-feature-flags-init`).
- **Pact gates (`can-i-deploy`/`record-deployment`): deferred to the dedicated change `ci-contract-pact-broker` (or a future C8).** C1 only adds a precondition check task (verify broker/consumer/pacts exist; if unmet → no jobs added, per `ci-contract-pact-broker` spec "Precondición de activación"). Inline activation is out of scope.

## skip_specs

This change adds no new capability spec. It modifies the operational state of existing workflows/environments. `skip_specs: true` with rationale: activation, concurrency, and environment configuration are infrastructure/operational changes, not behavioral spec changes. The parent change `cd-aws-deploy-pipeline` (a change, not a capability) provides context; this change does not modify any spec.

## Impact

- Affected specs: none (`skip_specs: true` — operational activation/concurrency/environment change). The earlier `cd-aws-deploy-pipeline` reference is retracted: no such capability exists.
- Affected code: `.github/workflows/deploy.yml`
- Esfuerzo: **S** (small)
- Bloqueante para: C2, C3, C5, C6, C8

## Dependencies

- AWS provisioning hitos 5.x/6.x (ECR, OIDC role, ECS cluster, VPC, ALB, RDS) — outside the repo, must be completed before Phase 2 can run.
- `vars.AWS_ROLE_ARN` must be populated as a **repository-level** variable (not environment-scoped; `ecr-push` gates on it without an `environment:` block).

## Risks

- OIDC role misconfiguration → workflow fails fast with clear error; documented in AWS provisioning hitos.
- Concurrency group collision across environments → mitigated by per-environment group naming.
- Environment secrets not populated → Phase 2 cannot run; documented as prerequisite.

## Decisions

- **Concurrency**: `queue: max` (not `cancel-in-progress`) to avoid losing intermediate deploys.
- **OIDC**: no long-lived credentials; role scoped to repo+branch+environment.
- **Activation**: workflow enabled only after AWS provisioning hitos completed.

## Blocking from day 1

- Workflow must be enabled and OIDC verified before Phase 2.
- Negative test: missing `AWS_ROLE_ARN` → workflow fails with clear error.
