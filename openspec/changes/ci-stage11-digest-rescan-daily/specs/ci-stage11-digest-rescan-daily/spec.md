# Spec - ci-stage11-digest-rescan-daily

## ADDED Requirements

### Requirement: Daily digest rescan with Trivy

A daily cron MUST rescan deployed digests with Trivy (HIGH/CRITICAL, blocking), consuming ~5 min/day (~150 min/mes), counted in the cross-stage budget.

#### Scenario: CVE found -> fail

- WHEN Trivy finds a HIGH/CRITICAL CVE in a deployed digest
- THEN the rescan fails (blocking).

#### Scenario: Budget counted

- WHEN the rescan runs
- THEN its minutes are counted by ci-budget-cross-stage.
