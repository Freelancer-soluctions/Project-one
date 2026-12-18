# Spec Delta

## Purpose

Topología de agregadores de Stage 9: modos `stage9-testing`, `stage9-performance`, `stage9-governance`,
`stage9-security`, `stage9-complete` en `scripts/ci/stage-aggregator-verdict.mjs`, jobs correspondientes en
`deploy.yml` y enganche al agregador raíz. Ningún skip autorizado.

## ADDED Requirements

### Requirement: stage9 aggregator modes exist

The system SHALL provide the modes `stage9-testing`, `stage9-performance`, `stage9-governance`,
`stage9-security` and `stage9-complete` in `scripts/ci/stage-aggregator-verdict.mjs`, each with an empty allowed-skip
set.

#### Scenario: stage9-testing aggregates UAT gate and evidence archive

- **WHEN** jobs `cd-stage9-acceptance-verification` and `cd-stage9-evidence-archive` report `success`
- **THEN** invoking the script with mode `stage9-testing` exits 0

#### Scenario: stage9-complete blocks on any failed gate

- **WHEN** any of `stage9-testing`, `stage9-performance`, `stage9-governance`, `stage9-security` reports `failure`
- **THEN** invoking the script with mode `stage9-complete` exits 1

#### Scenario: no skip authorized

- **WHEN** a job in any stage9 aggregator reports `skipped`
- **THEN** the verdict is still computed from `failure`/`cancelled` only, and the allowed-skip set for every stage9 mode is empty

### Requirement: aggregator jobs in deploy.yml

`.github/workflows/deploy.yml` SHALL contain jobs `stage9-testing`, `stage9-performance`, `stage9-governance`,
`stage9-security` and `stage9-complete`, each with `if: ${{ always() }}` and `timeout-minutes: 5`, in a region
labelled `STAGE 9 AGGREGATORS`, each running the verdict step.

#### Scenario: jobs present with verdict step

- **WHEN** the workflow is parsed
- **THEN** all five jobs exist with `if: ${{ always() }}`, `timeout-minutes: 5` and the verdict step

### Requirement: root aggregator engagement

The root deploy aggregator SHALL include `stage9-complete` in its `needs`.

#### Scenario: stage9-complete engaged

- **WHEN** the root aggregator runs
- **THEN** `stage9-complete` is in its `needs` list
