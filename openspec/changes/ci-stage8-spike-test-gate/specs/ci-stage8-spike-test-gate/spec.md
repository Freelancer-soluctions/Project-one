# Spec - ci-stage8-spike-test-gate

## ADDED Requirements

### Requirement: Spike test ~7 min with base -> burst -> recovery

Spike test MUST run ~7 min: baseline -> short burst -> recovery window; criterion: p95 and error rate return to the baseline band (+-10%, k6 heuristic, calibrate).

#### Scenario: Recovery within band

- WHEN p95 and error rate return to baseline +-10% after the burst
- THEN the gate passes.

#### Scenario: No recovery -> fail

- WHEN metrics do not return to band
- THEN the gate fails.
