# api-breaking-changes-gate Specification

## Purpose

Detect breaking changes in the OpenAPI contract (`apps/server/openapi.yaml`) between a PR and `origin/main` using oasdiff, failing the build when consumers would be broken. Provides a blocking gate in the quality substage before merge.

## Requirements

### Requirement: API Breaking Changes Gate

The CI pipeline SHALL include an `api-breaking-changes` job that compares the committed OpenAPI spec (`apps/server/openapi.yaml`) against the base version on `origin/main` using oasdiff, detecting changes that break existing API consumers (removed fields, type changes, removed endpoints, etc.), and failing the build when breaking changes are detected (`fail-on: ERR`).

#### Scenario: Breaking change detected in PR

- **GIVEN** a PR modifies `apps/server/openapi.yaml` introducing a breaking change (e.g., removing a required response field)
- **WHEN** the `api-breaking-changes` job runs
- **THEN** oasdiff exits with code 1 (breaking change detected)
- **AND** the job fails
- **AND** the `prebuild-quality-complete` aggregator fails
- **AND** the PR cannot merge (gate bloqueante)

#### Scenario: No breaking changes in PR

- **GIVEN** a PR modifies `apps/server/openapi.yaml` with only additive/non-breaking changes
- **WHEN** the `api-breaking-changes` job runs
- **THEN** oasdiff exits with code 0 (no breaking changes)
- **AND** the job passes
- **AND** the PR can merge (if all other gates pass)

#### Scenario: Spec base not found in origin/main (first time)

- **GIVEN** the spec `apps/server/openapi.yaml` does not exist in `origin/main`
- **WHEN** the `api-breaking-changes` job runs
- **THEN** the guard step outputs `exists=false`
- **AND** the oasdiff step is skipped (no comparison possible)
- **AND** the job passes (no blocking)

#### Scenario: Spec not parseable (exit 102)

- **GIVEN** the OpenAPI spec contains a syntax error (invalid YAML/JSON)
- **WHEN** the `api-breaking-changes` job runs
- **THEN** oasdiff exits with code 102 (spec cannot be loaded/parsed)
- **AND** the job fails
- **AND** the `prebuild-quality-complete` aggregator fails (fail-closed)
- **AND** the PR is blocked from merging

#### Scenario: Fork PR (no pull-requests: write permission)

- **GIVEN** a PR originates from a fork (no `pull-requests: write` permission)
- **WHEN** the `api-breaking-changes` job runs and detects changes
- **THEN** the job still runs and oasdiff still evaluates breaking changes
- **AND** the PR comment link falls back to the job summary
- **AND** the job exit code determines pass/fail (gate remains blocking)
- **AND** the job does NOT use `pull_request_target` (security)

#### Scenario: oasdiff comments on PR

- **GIVEN** the `api-breaking-changes` job runs on a pull request
- **WHEN** oasdiff detects changes (breaking or non-breaking)
- **THEN** a comment is posted on the PR with the list of changes and a link to the side-by-side review
- **AND** the comment includes the oasdiff report

#### Scenario: Evidence uploaded as artifact

- **GIVEN** the `api-breaking-changes` job runs
- **WHEN** the job completes (pass or fail) and `oasdiff-report.txt` was generated
- **THEN** the oasdiff report is uploaded as a CI artifact named `oasdiff-breaking-report`
- **AND** the artifact is available for audit/compliance review
- **AND** the upload uses `if: always() && hashFiles('oasdiff-report.txt') != ''`

#### Scenario: Policy file .oasdiff.yaml governs severity

- **GIVEN** a `.oasdiff.yaml` file exists in the repository root
- **WHEN** the `api-breaking-changes` job runs
- **THEN** oasdiff reads the policy from `.oasdiff.yaml` (precedence: input `with:` > `.oasdiff.yaml` > defaults)
- **AND** the `fail-on` threshold is `ERR` (breaking changes block the PR)

#### Scenario: PR comment contains summary and review link

- **GIVEN** the `api-breaking-changes` job runs on a same-repo PR
- **WHEN** oasdiff produces findings
- **THEN** the PR comment SHALL contain a summary of the breaking changes and a link to the side-by-side review
- **AND** the full report SHALL be available in the uploaded artifact `oasdiff-breaking-report`, not necessarily in the comment body

#### Scenario: Fork PR does not post a comment

- **GIVEN** the PR originates from a fork
- **WHEN** the `api-breaking-changes` job runs
- **THEN** no PR comment SHALL be posted (insufficient permissions)
- **AND** the job result (pass/fail) and artifact upload SHALL still apply

#### Scenario: Missing base ref fails closed

- **GIVEN** `origin/<base_ref>` does not exist in the shallow checkout
- **WHEN** the guard runs
- **THEN** the job SHALL exit with code 1 (configuration error) and fail the build
- **AND** it SHALL NOT silently skip

#### Scenario: Clean pass produces no breaking artifact

- **GIVEN** no breaking changes are detected
- **WHEN** the job completes
- **THEN** the artifact upload SHALL be skipped (`if: always() && hashFiles('oasdiff-report.txt') != ''`)
- **AND** the job SHALL pass

### Requirement: oasdiff Job Wiring

The `api-breaking-changes` job SHALL be path-scoped to `server` changes and included in the `needs` list of `prebuild-quality-complete` aggregator, so that breaking changes block the PR merge (gate bloqueante desde el día 1).

#### Scenario: Job path-scoped to server

- **GIVEN** a PR that only modifies client files (no server changes)
- **WHEN** the CI pipeline runs
- **THEN** the `api-breaking-changes` job is skipped (path-scoped to `server`)
- **AND** the aggregator tolerates the skip (like `api-contract`)

#### Scenario: Job blocks PR on breaking change

- **GIVEN** a PR introduces a breaking change in the OpenAPI spec
- **WHEN** the `api-breaking-changes` job fails (exit code 1)
- **THEN** the `prebuild-quality-complete` aggregator fails
- **AND** the PR cannot merge (required check)

### Requirement: oasdiff Configuration

The repository SHALL include a `.oasdiff.yaml` file in the root that defines the breaking change policy (`fail-on: ERR`), ensuring consistent behavior between local runs and CI.

#### Scenario: Local and CI use same policy

- **GIVEN** a developer runs `oasdiff breaking` locally
- **WHEN** `.oasdiff.yaml` exists in the repository root
- **THEN** oasdiff applies the same `fail-on: ERR` policy as CI
- **AND** results are consistent between local and CI environments
