# Proposal

## Why

Compute validity: EKS Auto Mode max 21 days node lifetime (reducible, auto-replaced); managed node groups require patched AMI rollout. Alert on stale nodes/tasks.

## What Changes

- Node/AMI age check ≤21 days (EKS Auto Mode) or patched AMI (managed).
- Alert on task retirement events (AWS Health) for Fargate.
- Verify service task replacement and standalone task lifetime.

## Capabilities

### New Capabilities

- `cd-stage11-compute-validity`: Compute validity check (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected infra: EKS/ECS.
- Affected workflows: validity check job.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid monitoring (GuardDuty).

## Riesgos

- Platform-dependent (EKS vs Fargate).

## Dependencias

- (none)

## Veredicto blocking/advisory

- **BLOCKING** (cond. skip si no hay EKS/managed nodes — plataforma es ECS Fargate; si no hay nodos EKS, reclasificar como conditional-ADVISORY con regla N/A explícita).
