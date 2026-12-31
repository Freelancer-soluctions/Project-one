# Spec Delta — ci-coverage-mutation-cross

## Purpose

Cross-analyze Stryker mutation survivors against coverage data to distinguish "covered-but-surviving" mutants (tests execute the code but don't assert behavior) from "uncovered" mutants, enabling targeted test improvements.

## ADDED Requirements

### Requirement: Mutation survivors SHALL be cross-referenced with coverage per file

A script SHALL join Stryker's mutation report (`reports/mutation/mutation.json` or per-shard reports under `reports/mutation/shards/`) with `coverage-summary.json` and produce per-file buckets: `uncovered` (NoCoverage-equivalent), `covered-but-surviving`, and `killed`.

#### Scenario: Cross-analysis report generated

- **WHEN** the script runs against a mutation report and coverage summary
- **THEN** it SHALL output per-file counts for each bucket
- **AND** it SHALL identify files with `covered-but-surviving` mutants
- **Test:** Unit

### Requirement: Critical paths SHALL gate on covered-but-surviving

Files listed in `.coverage-critical-paths.json` SHALL fail the gate if they have any `covered-but-surviving` mutants.

#### Scenario: Critical path with surviving mutants fails

- **WHEN** a critical-path file has `covered-but-surviving` mutants
- **THEN** the gate SHALL fail
- **AND** the file and mutant details SHALL be reported
- **Test:** Integration
