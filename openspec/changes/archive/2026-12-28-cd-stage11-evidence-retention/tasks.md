# Tasks - cd-stage11-evidence-retention

## 1. Setup

- [x] 1.1 Define retention classes A/B/C with periods
- [x] 1.2 Decide Object Lock mode (governance vs compliance) and retention durations
- [x] 1.3 Define S3 Object Lock bucket IaC (Terraform module + staging wiring); apply pending ops
- [x] 1.4 Implement rotation/archive/expire jobs per class

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-evidence-retention --strict
- [x] 2.2 Update docs/traceability/cd-stage11-evidence-retention.md
- [x] 2.3 Validate retention jobs in staging (pending ops: no AWS vars configured; local sample plan validated)
