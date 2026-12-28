# ci-budget-cross-stage Specification

## Purpose

TBD - created by archiving change ci-budget-cross-stage. Update Purpose after archive.

## Requirements

### Requirement: Cross-stage minutes budget guard

The budget guard MUST account for Stage 8/11 scheduled jobs (soak, synthetic, Prowler, rescan, mutation) and fail if the cross-stage total exceeds the limit.

#### Scenario: Budget exceeded -> fail

- WHEN the cross-stage total exceeds the configured limit
- THEN the guard fails.

#### Scenario: Budget within limit -> pass

- WHEN the cross-stage total is within limit
- THEN the guard passes.
