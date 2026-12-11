## Purpose

Actualización del enumerado de miembros de `prebuild-tests-complete` para reflejar el job `test-integration-narrow` (décimo miembro) y los gates de higiene/cobertura ya existentes.

## MODIFIED Requirements

### Requirement: prebuild-tests-complete

The `prebuild-tests-complete` aggregator SHALL depend on the jobs of the pre-build testing sub-stage, including the
original 5 jobs (`test-unit-client`, `test-unit-server`, `client-coverage`, `server-coverage`, `property-tests`) plus
`test-integration-narrow` (narrow integration subset, source-level) and the hygiene/coverage gates
(`snapshot-update-gate`, `client-snapshot-size`, `coverage-floor-guard`, `coverage-full-gate`). `test-unit-client`,
`test-unit-server` and `property-tests` are the tier-1 unit-test jobs of the prebuild testing tier;
`client-coverage` and `server-coverage` are the coverage-tripwire jobs and SHALL remain defined outside the Substage 2D
block (their physical location does not move).

`test-integration` and `test-smoke` SHALL NOT be part of this `needs` array: both are physically defined in STAGE 4
POST-BUILD, so listing them here gave a prebuild verdict two post-build members. They belong to
`postbuild-tests-complete` exclusively.

All members SHALL be **blocking**: none of them SHALL declare `continue-on-error`. A `failure` of any member
SHALL make this aggregator report failure, and the failure SHALL reach `ci-complete`, its only consumer.

The jobs `test-e2e` and `coverage` do NOT exist as job names in ci.yml, and `e2e` stays excluded (`if: false`,
explicitly out of scope).

#### Scenario: Unit-tests aggregator needs resolution

- **WHEN** `prebuild-tests-complete` runs
- **THEN** its `needs` array contains the original 5 jobs plus `test-integration-narrow` and the hygiene/coverage gates — no more, no less
- **AND** `test-integration` and `test-smoke` are absent from it

#### Scenario: property-tests is blocking

- **WHEN** `property-tests` finalizes with `failure`
- **THEN** `prebuild-tests-complete` finalizes with failure — the record-only posture of FASE 1 no longer applies to
  this member
- **AND** the job is listed in the aggregator's `needs` regardless, so the tier-1 inventory stays complete

#### Scenario: Post-build jobs are not aggregated by a prebuild verdict

- **WHEN** the `needs` of the four prebuild aggregators are inspected for jobs physically defined in STAGE 3 BUILD or
  STAGE 4 POST-BUILD
- **THEN** no such job appears in any of them
- **AND** `test-integration` and `test-smoke` appear only in `postbuild-tests-complete.needs`

#### Scenario: Path-skipped jobs count as passing

- **WHEN** a PR touches only `apps/client/**`, so `test-unit-server` and `server-coverage` are skipped by their path
  conditions
- **THEN** the aggregator treats the skipped `needs` as passing and finalizes with success if the client-side chain
  (`test-unit-client`, `client-coverage`) is green

#### Scenario: Coverage tripwire failure propagates

- **WHEN** `server-coverage` finalizes with `failure` (coverage below the workspace thresholds or a missing/stale
  summary)
- **THEN** `prebuild-tests-complete` finalizes with failure and `ci-complete` fails
- **AND** the coverage bridge also fails the job through its own `Propagate shard failure` step when its upstream
  `test-unit-server` failed, so a red suite cannot be masked by a green-looking merge
