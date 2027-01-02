# Spec Delta — smart-ordering-recency

## Purpose

Weight failure counts by recency (more recent failures weigh more) instead of flat sums across N=3 runs.

## ADDED Requirements

### Requirement: Failure counts SHALL use recency weighting

`failureCounts()` SHALL weight failures by recency: `weight = failures * (index+1)/runs.length` (later runs weigh more).

#### Scenario: Recency weighting applied

- **WHEN** two files have failures in different runs
- **THEN** the file failing in the most recent run SHALL rank higher
- **AND** the spec's "plain failure-count ordering" wording SHALL be updated
- **Test:** Unit

### Requirement: Spec SHALL be updated

The smart-test-ordering spec SHALL update "plain failure-count ordering" to "recency-weighted failure-count ordering".

#### Scenario: Spec updated

- **WHEN** the change is complete
- **THEN** the spec SHALL reference recency-weighted ordering
- **Test:** Unit
