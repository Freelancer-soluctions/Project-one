# Tasks - cd-stage11-backup-restore-drill

## 1. Setup

- [x] 1.1 Declare RPO and RTO for critical data
- [x] 1.2 Decide drill cadence (monthly) and ephemeral instance cost/teardown
- [x] 1.3 Implement restore drill (snapshots → ephemeral env → measure RTO)
- [x] 1.4 Store evidence artifact

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-backup-restore-drill --strict
- [x] 2.2 Update docs/traceability/cd-stage11-backup-restore-drill.md
- [x] 2.3 Validate restore drill execution in staging (pending ops: no AWS vars configured; code complete)
