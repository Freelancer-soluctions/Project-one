# Spec Delta - smart-test-ordering

## MODIFIED Requirements

### Requirement: Flaky-aware ranking degradation

The fail-first ranking SHALL NOT promote a test file that is flagged as flaky or listed in quarantine above a deterministically failing file with comparable recent failures: flaky evidence degrades a file in the ranking, it never ascends it. The ranking SHALL use recency-weighted failure counts (weight = failures \* (index+1)/runs.length, later runs weigh more) instead of flat sums. Quarantine exclusions of blocking PR runs SHALL keep happening by exclusion after selection — ordering SHALL NOT resurrect a quarantined test into a blocking PR run — and when no flaky evidence is available the ranking SHALL remain exactly the failure-count order (degradation is best-effort, never a new failure mode).

#### Scenario: Flaky file degrades in the ranking

- **WHEN** two files have the same recent failure count and one is flagged flaky in the latest flaky-retries evidence while the other fails deterministically
- **THEN** the deterministic file runs first and the flaky file is ranked below it

#### Scenario: Recency weighting applied

- **WHEN** two files have failures in different runs
- **THEN** the file failing in the most recent run SHALL rank higher
- **AND** the spec references recency-weighted ordering

#### Scenario: Quarantined test is not resurrected by ordering

- **WHEN** a file listed in `.github/flaky-quarantine.yml` has failures in the ordering history
- **THEN** the ranking does not promote it, and the blocking PR run still excludes it through the quarantine list applied after selection (`quarantine-exclude.mjs` unchanged)

#### Scenario: Absent flaky evidence changes nothing

- **WHEN** no flaky evidence is available
- **THEN** the ranking SHALL remain exactly the failure-count order (degradation is best-effort, never a new failure mode)

## ADDED Requirements

### Requirement: Framework limitations documented

The spec SHALL document that per-test ordering, ML ordering, mutation×ordering and cross-workspace ordering are framework limitations or non-goals.

#### Scenario: Framework limits documented

- **WHEN** a developer reviews the smart test ordering spec
- **THEN** they SHALL find a section explaining the framework limitations
