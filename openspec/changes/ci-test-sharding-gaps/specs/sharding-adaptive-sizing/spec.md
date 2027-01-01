# Spec Delta — sharding-adaptive-sizing

## Purpose

Wire adaptive shard sizing (shard-plan.mjs) into test-discovery, using duration-target mode.

## ADDED Requirements

### Requirement: Adaptive sizing SHALL be wired in test-discovery

`shard-plan.mjs` SHALL be called in test-discovery to compute shard count from selection size.

#### Scenario: Adaptive sizing active

- **WHEN** test-discovery runs
- **THEN** it SHALL call `shard-plan.mjs --selected=N --maxShards=M --perShardBudget=K`
- **AND** it SHALL emit shard matrix with computed shard count
- **Test:** Integration

### Requirement: Adaptive sizing SHALL be conditional

Adaptive sizing SHALL only activate when sharding is enabled (suites exceed 5-8 min threshold).

#### Scenario: Conditional activation

- **WHEN** suites are under the sharding threshold
- **THEN** adaptive sizing SHALL NOT activate
- **AND** N=1 (single runner) SHALL be used
- **Test:** Unit
