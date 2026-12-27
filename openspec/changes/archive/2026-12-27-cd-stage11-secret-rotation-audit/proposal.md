# Proposal

## Why

ECS injects secrets at container start; after rotation a new task is required. Stage 11 must audit that running tasks started after the last rotation, and verify no long-lived credentials in CI (OIDC, Stage 6).

## What Changes

- Inventory secrets by class (DB, third-party tokens, deploy credentials) with max age, last rotation date, expiry alert.
- Verify running ECS tasks started after last rotation; force new deployment if not.
- Verify no long-lived CI credentials (OIDC, Stage 6).
- Agnostic of tool (Vault/ESO are K8s; ECS uses Secrets Manager/Parameter Store in task def).

## Capabilities

### New Capabilities

- `cd-stage11-secret-rotation-audit`: Secret rotation audit (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected infra: ECS task definitions, Secrets Manager/SSM.
- Affected workflows: audit job.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Vault/ESO (K8s-specific; ECS uses Secrets Manager/SSM).

## Riesgos

- Secrets injected at start → rotation requires redeploy.

## Dependencias

- `cd-stage6-runtime-activation`

## Veredicto blocking/advisory

- **BLOCKING**: secret hygiene is security-critical.
