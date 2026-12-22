# Proposal

## Why

Backups and restore drills lack a defined owner and RPO/RTO. No free managed backup-testing service verified; use AWS-native snapshots + restore to ephemeral env + RTO measurement. Annotated as gap (not blocking Stage 11 completion).

## What Changes

- Define RPO/RTO for critical data.
- Implement restore drill: AWS-native snapshots → restore to ephemeral env → measure RTO → evidence artifact.
- Annotate as gap (storage cost for snapshots).

## Capabilities

### New Capabilities

- `cd-stage11-backup-restore-drill`: Backup & restore drill (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected infra: RDS/EBS snapshots, ephemeral env.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid backup services.
- Blocking Stage 11 completion.

## Riesgos

- Storage cost for snapshots.
- No free managed backup-testing service verified (gap).

## Dependencias

- `cd-stage10-iac-apply` (AWS infra for snapshots)
- Ephemeral environment mechanism (ci-e2e-ephemeral-critical / preview env)

## Veredicto blocking/advisory

- **ADVISORY** (gap): drill/reporting; not a deploy gate.
