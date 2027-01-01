# Spec Delta — sharding-balance-observability

## Purpose

Implement per-shard balance metrics (duration, max/min ratio, straggler share, billed-minutes) in the step summary.

## ADDED Requirements

### Requirement: Balance metrics SHALL be published

The bridge job SHALL aggregate per-shard durations and publish max/min ratio, straggler share, and billed-minutes to the step summary.

#### Scenario: Balance metrics published

- **WHEN** shards complete
- **THEN** the bridge job SHALL publish max/min ratio
- **AND** it SHALL publish straggler share
- **AND** it SHALL publish billed-minutes vs baseline
- **Test:** Integration

### Requirement: Balance metrics SHALL be persisted

Balance metrics SHALL be appended to a JSON artifact for trend tracking.

#### Scenario: Metrics persisted

- **WHEN** balance metrics are computed
- **THEN** they SHALL be appended to a JSON artifact
- **AND** the artifact SHALL be uploaded with retention
- **Test:** Integration
