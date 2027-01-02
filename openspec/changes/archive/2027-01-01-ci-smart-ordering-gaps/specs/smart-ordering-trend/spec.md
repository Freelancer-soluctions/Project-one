# Spec Delta — smart-ordering-trend

## Purpose

Persist TTFF/hit-rate metrics over time to enable evidence-based tuning of the history window N and proof that ordering helps.

## ADDED Requirements

### Requirement: TTFF metrics SHALL be appended to a trend file

Cross-run persistence: restore ttff-trend.jsonl from the previous artifact before append (best-effort, degrade if absent).

After each run, TTFF wall-clock, % suite to first fail, and hit-rate SHALL be appended to `reports/ttff-trend.jsonl`.

#### Scenario: Trend appended

- **WHEN** a test run completes
- **THEN** one jsonl line SHALL be appended with TTFF metrics
- **AND** the file SHALL be uploaded as an artifact (retention 90d)
- **Test:** Integration

### Requirement: Trend report SHALL be renderable

A `--report` mode SHALL render TTFF trend, hit-rate trend, and ordering effectiveness over time.

#### Scenario: Report rendered

- **WHEN** `ttff-metric.mjs --report` runs
- **THEN** it SHALL output TTFF trend and hit-rate trend
- **Test:** Unit
