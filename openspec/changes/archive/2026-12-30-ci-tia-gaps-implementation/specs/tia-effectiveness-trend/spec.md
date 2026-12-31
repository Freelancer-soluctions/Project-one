# Spec Delta — tia-effectiveness-trend

## Purpose

Track TIA effectiveness over time by appending selection ratio, time saved, and scope distribution to a jsonl file, enabling trend analysis and proof that TIA saves time.

## ADDED Requirements

### Requirement: TIA metrics SHALL be appended to a trend file

After each TIA run, selection metrics (files selected, total files, injected count, scope, wall-time) SHALL be appended to `reports/tia-trend.jsonl`.

#### Scenario: Trend appended

- **WHEN** a TIA run completes
- **THEN** one jsonl line SHALL be appended with selection metrics
- **AND** the file SHALL be uploaded as an artifact (retention 90d)
- **Test:** Integration

### Requirement: Trend report SHALL be renderable

A `--report` mode SHALL render p50/p95 selection ratio, injected share, scope distribution, and wall-time delta.

#### Scenario: Report rendered

- **WHEN** `tia-trend.mjs --report` runs
- **THEN** it SHALL output selection ratio, injected share, and scope distribution
- **Test:** Unit

#### Scenario: Append failure reports error

- **WHEN** tia-trend.jsonl is not writable
- **THEN** the script SHALL fail with a clear error
- **Test:** Unit
