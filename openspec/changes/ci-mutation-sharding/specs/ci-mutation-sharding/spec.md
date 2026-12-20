# Spec Delta

## Purpose

Optional parallel sharding of full sweep with custom JSON report merge.

## ADDED Requirements

### Requirement: Parallel sharding shall be supported

The system SHALL support parallel matrix sharding of the full sweep (`--mutate file:start-end`).

#### Scenario: Sharding runs

- **WHEN** sharding is enabled
- **THEN** the full sweep runs in parallel matrix jobs

### Requirement: Reports shall be merged

The system SHALL merge per-shard JSON reports into a single report.

#### Scenario: Merge

- **WHEN** all shards complete
- **THEN** reports are merged into one
