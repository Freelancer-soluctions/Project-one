# Spec Delta — sharding-selection-centralization

## Purpose

Resolve TIA scope and selection once in test-discovery, emit selected-file list, and derive shard count from selection size.

## ADDED Requirements

### Requirement: Selection SHALL run once centrally

TIA scope resolution and selection SHALL run in test-discovery, not in each shard leg.

#### Scenario: Central selection

- **WHEN** test-discovery runs
- **THEN** it SHALL resolve TIA scope and run tia-select in audit mode
- **AND** it SHALL emit selected-file list as artifact
- **Test:** Integration

### Requirement: Shard legs SHALL consume selected list

Shard legs SHALL consume the selected-file list instead of re-running tia-select.

#### Scenario: No redundant selection

- **WHEN** shard legs run
- **THEN** they SHALL NOT re-run tia-select
- **AND** they SHALL use the pre-computed selected-file list
- **Test:** Integration
