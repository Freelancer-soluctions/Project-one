# Spec Delta — ci-coverage-pr-comment

## Purpose

Surface the diff-coverage verdict (already enforced by diff-coverage.mjs) as a sticky PR comment so reviewers can see per-changed-file coverage without opening job logs.

## ADDED Requirements

### Requirement: Diff-coverage verdict SHALL be posted as sticky PR comment

After the diff-coverage step runs (client and server), a sticky PR comment SHALL be upserted with per-changed-file coverage percentages and the gate verdict (pass/fail).

#### Scenario: Sticky comment posted on PR

- **WHEN** diff-coverage runs on a pull request
- **THEN** a sticky comment SHALL be created or updated with per-file coverage and verdict
- **AND** the comment SHALL use the existing sticky-comment pattern (reuse snapshot PR comment mechanism)
- **Test:** Integration

### Requirement: Sticky comment SHALL post even on failure

The sticky comment step SHALL run with `if: always()` so that failures still produce a visible comment.

#### Scenario: Comment posted on failure

- **WHEN** diff-coverage fails
- **THEN** the sticky comment SHALL still be posted with the failure details
- **Test:** Integration
