# Spec - ci-stage8-load-test-gate

## ADDED Requirements

### Requirement: Perf smoke precedes every staging deploy

A perf smoke (valid script + minimal load) MUST run on every deploy to staging before the full load gate.

#### Scenario: Smoke fails -> gate skipped

- WHEN perf smoke fails
- THEN the load gate is skipped and the deploy is not promoted.

### Requirement: Constant-arrival-rate executor with p95 + error + dropped_iterations thresholds

Load test MUST use constant-arrival-rate (open model), 5-60 min, with thresholds on p95, error rate, and dropped_iterations (if the rate was not sustained, the run is INVALID).

#### Scenario: Dropped iterations invalidates run

- WHEN dropped_iterations > 0
- THEN the run is marked invalid and does not gate.

### Requirement: Own 429 counter; abortOnFail + delayAbortEval

The test MUST count 429 responses with a dedicated Counter (not http_req_failed), with abortOnFail + delayAbortEval on error rate as safety cutoff.

#### Scenario: Error rate cutoff triggers abort

- WHEN error rate exceeds the safety threshold
- THEN the run aborts.

### Requirement: Thresholds from PRD/NFR or warn-only for <=3 runs

Umbrales MUST come from PRD/NFR; if absent, warn-only until 3 successful runs with stable dispersion, then blocking.

#### Scenario: Warn-only ratchet

- WHEN fewer than 3 successful runs exist
- THEN the gate is warn-only (non-blocking).

### Requirement: Output summary JSON + baseline.json

The gate MUST emit summary JSON + baseline.json consumed by Stages 9, 10 and 11.

#### Scenario: baseline.json present

- WHEN the gate completes
- THEN baseline.json is uploaded as artifact.
