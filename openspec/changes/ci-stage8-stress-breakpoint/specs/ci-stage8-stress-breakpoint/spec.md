# Spec - ci-stage8-stress-breakpoint

## ADDED Requirements

### Requirement: Stress test is informative + survival (advisory by design)

Stress test MUST run with load > average for 5-60 min; criterion: survives and recovers. It is advisory by design (no stable pass/fail for capacity discovery). Breakpoint capacity runs only via workflow_dispatch, without gate.

#### Scenario: Survival criterion

- WHEN the system survives and recovers under stress load
- THEN the run is recorded as informative evidence (non-blocking).
