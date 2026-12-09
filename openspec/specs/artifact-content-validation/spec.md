# artifact-content-validation Specification

## Purpose

Validates the content and structure of Docker images before publication: verifies that expected files (version.json) are present and that prohibited files (.git, .env, tests) are absent, using container-structure-test with the tar driver (no Docker daemon required).

## Requirements

### Requirement: Container Content Validation Gate

The CI pipeline SHALL include an `artifact-content-validation` job that validates the Docker image content (expected files present, forbidden files absent, metadata correct) using container-structure-test with the `tar` driver (no Docker daemon required), and fails the build when validation fails.

#### Scenario: Expected file present

- **GIVEN** the Docker image contains `version.json` at `/app/apps/server/dist/version.json`
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the file existence test passes (shouldExist: true)
- **AND** the job continues to next test

#### Scenario: Expected file absent (gate fails)

- **GIVEN** the Docker image does not contain `version.json` at `/app/apps/server/dist/version.json`
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the file existence test fails (shouldExist: true but file absent)
- **AND** the job exits with code 1
- **AND** the `build-quality-complete` aggregator fails

#### Scenario: Forbidden file absent

- **GIVEN** the Docker image does not contain `.git`, `.env`, `.env.*`, `tests/`, or `*.test.ts` files
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the file existence tests pass (shouldExist: false)
- **AND** the job continues to next test

#### Scenario: Forbidden file present (gate fails)

- **GIVEN** the Docker image contains a forbidden file (e.g., `.env`, `node_modules/.cache`)
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the file existence test fails (shouldExist: false but file exists)
- **AND** the job exits with code 1
- **AND** the `build-quality-complete` aggregator fails

#### Scenario: Metadata validation (acotada)

- **GIVEN** the Docker image has metadata (user: app, envVars: NODE_ENV=production, unboundEnvVars: secret names)
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the metadata tests verify user is non-root (app), NODE_ENV is production, and no secret values leak into envVars
- **AND** OCI labels (revision, created, source, version) are NOT validated here (validated in `oci-labels-version-coherence` job)
- **AND** the job passes if all metadata checks are correct

#### Scenario: Driver tar (no Docker daemon)

- **GIVEN** the CI runner has no Docker daemon
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the job uses `--driver tar` with the exported image tar
- **AND** file existence and metadata tests pass (commandTests are NOT supported with tar driver)
- **AND** the job exits with code 0 (pass) or 1 (fail)

#### Scenario: Static config (no dynamic SHA injection)

- **GIVEN** the CST configuration is static in `apps/server/cst-config.yaml`
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the config validates file existence (expected/absent) and metadata (user, env, unboundEnvVars)
- **AND** the config does not use `commandTests` (not supported with tar driver)
- **AND** the config does not assert OCI labels (those are validated in `oci-labels-version-coherence` job)

#### Scenario: CST active (v1.22.1, not in maintenance)

- **GIVEN** container-structure-test is actively maintained (v1.22.1 as of Dec 2025)
- **WHEN** the job is implemented
- **THEN** CST is installed via Mise (aqua backend) with version pinned in mise.toml and mise.lock
- **AND** the config uses the tar driver (no Docker daemon required)
- **AND** commandTests are NOT used (not supported with tar driver)

### Requirement: Build Quality Aggregator

The CI pipeline SHALL include a `build-quality-complete` aggregator in build.yml that is strict (any non-success fails) and gates the build quality stage, with `needs` including `image`, `artifact-content-validation`, and future quality jobs.

#### Scenario: Aggregator fails on validation failure

- **GIVEN** the `artifact-content-validation` job fails (exit code 1)
- **WHEN** the `build-quality-complete` aggregator runs
- **THEN** the aggregator fails (fail-closed)
- **AND** the pipeline is blocked only after the aggregator is bound as required check in ruleset 21227644

#### Scenario: Aggregator passes on all success

- **GIVEN** all quality jobs pass
- **WHEN** the `build-quality-complete` aggregator runs
- **THEN** the aggregator passes
- **AND** the pipeline continues to next stage
