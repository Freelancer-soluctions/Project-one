# Spec Delta — sharding-artifact-naming

## Purpose

Suffix all per-shard artifacts (flaky-evidence, tia-history, coverage) with shard index to prevent immutable artifact collisions at N>1.

## ADDED Requirements

### Requirement: All per-shard artifacts SHALL include shard index in name

Every artifact uploaded by a shard leg SHALL include the shard index in its name (e.g., `flaky-evidence-client-${{ matrix.shard }}`).

#### Scenario: Artifact names unique per shard

- **WHEN** multiple shards run
- **THEN** each artifact name SHALL be unique (includes shard index)
- **AND** no collision SHALL occur
- **Test:** Integration

### Requirement: JUnit merge SHALL produce one check per workspace

A fixed-name bridge job SHALL download all shard JUnit artifacts, merge them, and publish one check per workspace.

#### Scenario: Single check per workspace

- **WHEN** shards complete
- **THEN** one JUnit check SHALL be published per workspace
- **AND** it SHALL aggregate all shard results
- **Test:** Integration
