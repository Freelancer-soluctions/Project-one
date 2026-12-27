# Spec Delta

## ADDED Requirements

### Requirement: PR metadata aggregator (pr-metadata-complete)

The `pr-metadata.yml` workflow SHALL include an aggregator job `pr-metadata-complete` that needs both
`pr-title-lint` and `pr-body-lint`, following the same pattern as `ci-complete` in `ci.yml`. The aggregator
SHALL report a single status check `Governance: PR Metadata Complete` that the ruleset can bind as a required
check, ensuring both title and body validation block the merge.

#### Scenario: Aggregator passes when both jobs succeed

- **WHEN** both `pr-title-lint` and `pr-body-lint` succeed
- **THEN** `pr-metadata-complete` reports success
- **AND** the status check `Governance: PR Metadata Complete` is green

#### Scenario: Aggregator fails when either job fails

- **WHEN** `pr-title-lint` or `pr-body-lint` fails
- **THEN** `pr-metadata-complete` reports failure
- **AND** the status check `Governance: PR Metadata Complete` is red
- **AND** the merge is blocked (if bound to ruleset)

#### Scenario: Aggregator handles cancelled runs

- **WHEN** either `pr-title-lint` or `pr-body-lint` is cancelled
- **THEN** `pr-metadata-complete` reports failure (fail-closed)
- **AND** the status check `Governance: PR Metadata Complete` is red

#### Scenario: Aggregator uses if: always()

- **WHEN** the workflow runs
- **THEN** `pr-metadata-complete` has `if: always()` so it reports even if a dependency fails
- **AND** the aggregator does NOT skip when a dependency is skipped (no skip-authorization needed:
  a skipped dependency — e.g. a bot PR where `pr-body-lint` is skipped by design — does not block
  the aggregator, which still reports its own conclusion)
