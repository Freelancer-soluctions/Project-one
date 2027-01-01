# ci-stage8-performance-preconditions Specification

## Purpose

TBD - created by archiving change ci-stage8-performance-preconditions. Update Purpose after archive.

## Requirements

### Requirement: Stage 8 runs only after Stage 7 and never in parallel

Stage 8 MUST execute after Stage 7 completes, with concurrency group staging (never in parallel with Stage 7 jobs).

#### Scenario: Ordering enforced

- WHEN Stage 7 is not green
- THEN Stage 8 jobs are skipped.

### Requirement: Production parity documented

Each run MUST document production parity (replicas, requests/limits, HPA, rate-limit, data volume); if parity differs, results are comparative (regression) only, not capacity.

#### Scenario: Parity mismatch recorded

- WHEN staging differs from production
- THEN the run artifact records comparative only and no capacity claim is made.

### Requirement: Per-run registry (digest, commit, runner, date)

Each run MUST record the deployed digest, commit, runner and date as k6 tags.

#### Scenario: Registry present

- WHEN a run completes
- THEN summary JSON contains digest/commit/runner/date tags.

### Requirement: k6 generator CPU <= 80%

The k6 runner MUST have >=20% idle cycles (k6 uses up to 80%); at 100% the run is invalid.

#### Scenario: CPU exceeded

- WHEN k6 CPU usage exceeds 80%
- THEN the run is marked invalid.

### Requirement: AWS traffic legitimate and moderate

Stage 8 MUST use legitimate, moderate traffic; EKS requires written AWS Support confirmation (or Simulated Events >=2 weeks) before increasing volume; third parties stubbed; data seeded and cleaned.

#### Scenario: No approval -> no volume increase

- WHEN AWS approval ref is empty
- THEN load volume stays at smoke level.

### Requirement: Owns aggregator modes stage8-performance and stage8-complete

This change MUST create the stage8-performance and stage8-complete modes in scripts/ci/stage-aggregator-verdict.mjs (currently absent), with conditional-skip authorization for the conditional jobs.

#### Scenario: Modes registered

- WHEN the change is applied
- THEN stage-aggregator-verdict.mjs contains stage8-performance and stage8-complete modes with tests.
