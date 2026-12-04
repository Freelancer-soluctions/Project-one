# artifact-content-validation

## ADDED Requirements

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

#### Scenario: Metadata validation

- **GIVEN** the Docker image has OCI labels (org.opencontainers.image.revision, .created, .source, .version)
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the metadata tests verify the labels are present and non-empty
- **AND** the job passes if all labels are correct

#### Scenario: Driver tar (no Docker daemon)

- **GIVEN** the CI runner has no Docker daemon
- **WHEN** the `artifact-content-validation` job runs
- **THEN** the job uses `--driver tar` with the exported image tar
- **AND** file existence and metadata tests pass (commandTests are NOT supported with tar driver)
- **AND** the job exits with code 0 (pass) or 1 (fail)

#### Scenario: YAML generated with commit SHA

- **GIVEN** the pipeline generates the CST YAML in a step
- **WHEN** the YAML is created
- **THEN** the YAML includes `${{ github.sha }}` in the expected revision field
- **AND** the YAML is not static (generated per-run)

#### Scenario: CST in maintenance mode (risk accepted)

- **GIVEN** container-structure-test is in maintenance mode
- **WHEN** the job is implemented
- **THEN** the implementation documents this limitation
- **AND** Trivy config check is documented as fallback alternative

### Requirement: Build Quality Aggregator

The CI pipeline SHALL include a `build-quality-complete` aggregator in build.yml that is strict (any non-success fails) and gates the build quality stage, with `needs` including `image`, `artifact-content-validation`, and future quality jobs.

#### Scenario: Aggregator fails on validation failure

- **GIVEN** the `artifact-content-validation` job fails (exit code 1)
- **WHEN** the `build-quality-complete` aggregator runs
- **THEN** the aggregator fails
- **AND** the pipeline is blocked

#### Scenario: Aggregator passes on all success

- **GIVEN** all quality jobs pass
- **WHEN** the `build-quality-complete` aggregator runs
- **THEN** the aggregator passes
- **AND** the pipeline continues to next stage
