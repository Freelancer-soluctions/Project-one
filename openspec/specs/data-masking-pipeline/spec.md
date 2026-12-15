# data-masking-pipeline Specification

## Purpose

Define the data masking policy for Stage 6 (Deploy Staging): CI pipelines SHALL NOT use unmasked production data. The single source of volume data is the deterministic synthetic seed (`scripts/ci/seed-volume-db.mjs`). A masked copy of production is out of scope until a PII review approves it.

## Requirements

### Requirement: No unmasked production data in CI

Stage 6 pipelines SHALL NOT use unmasked production data. The single source of
volume data is the deterministic synthetic seed (`scripts/ci/seed-volume-db.mjs`);
a masked copy of production is out of scope until a PII review approves it
(decision record: `docs/ci-cd/stage-6-masked-data.md`).

#### Scenario: Synthetic seed only

- **WHEN** the volume or smoke jobs need data
- **THEN** they use the synthetic seed (no PII) and never a production dump

#### Scenario: Production copy requested

- **WHEN** someone proposes copying production data into staging/volume
- **THEN** the request is blocked until the PII review and masking rules exist

### Requirement: Fail-closed PII verification

The pipeline SHALL scan the data sample used by CI for PII shapes (email,
10-digit phone, RFC, CURP) and SHALL fail (exit 1) when any finding is present.

#### Scenario: Clean sample

- **WHEN** `scripts/ci/masked-data-verify.mjs` finds no PII pattern
- **THEN** the gate passes and the report has `passed: true`

#### Scenario: PII detected

- **WHEN** the scan finds an email, phone, RFC or CURP
- **THEN** the gate fails and the report lists rule, column and a masked sample

### Requirement: Decision record as single source of truth

The synthetic-vs-masked decision SHALL live in one document that C10
(`cd-stage6-migration-volume-verification`) consumes; a change of decision
requires updating that record first.

#### Scenario: Decision consumed by C10

- **WHEN** C10 documents its seed strategy
- **THEN** it links the decision record instead of restating it
