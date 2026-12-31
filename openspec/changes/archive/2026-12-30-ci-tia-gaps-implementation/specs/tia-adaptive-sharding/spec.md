# Spec Delta — tia-adaptive-sharding

## Purpose

Size the test shard fan-out based on TIA selection size, avoiding unnecessary runner overhead when few tests are selected.

## ADDED Requirements

### Requirement: Shard count SHALL be adaptive

The number of shards SHALL be `min(maxShards, ceil(selectedFiles / perShardBudget))`.

#### Scenario: Adaptive sharding

- **WHEN** TIA selects N tests
- **THEN** shard count SHALL be `min(maxShards, ceil(N / perShardBudget))`
- **AND** if N=0, full suite SHALL run on 1 shard
- **Test:** Integration

### Requirement: Adaptive sharding SHALL be conditional

Adaptive sharding SHALL only activate when TIA is blocking and shard N > 1.

#### Scenario: Conditional activation

- **WHEN** TIA is advisory or shard N = 1
- **THEN** adaptive sharding SHALL NOT activate
- **AND** static shard count SHALL be used
- **Test:** Unit
