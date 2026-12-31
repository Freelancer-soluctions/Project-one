# Spec Delta — tia-miss-detection

## Purpose

Detect false negatives by comparing nightly full-run failures against what TIA would have selected, proving (or refuting) that TIA doesn't miss regressions.

## ADDED Requirements

### Requirement: Nightly SHALL check for TIA misses

After the nightly full suite, a script SHALL check if any failed test would NOT have been selected by TIA for the same diff, and report misses.

#### Scenario: Miss detected

- **WHEN** a test fails in nightly full run but would not have been selected by TIA
- **THEN** it SHALL be reported as a miss with `::error::` annotation
- **AND** it SHALL be appended to tia-trend.jsonl
- **Test:** Integration

### Requirement: Miss detection SHALL be advisory

Miss detection SHALL NOT block the nightly workflow (advisory only).

#### Scenario: Advisory mode

- **WHEN** miss detection finds misses
- **THEN** the nightly workflow SHALL still complete
- **AND** misses SHALL be reported in the step summary
- **Test:** Integration
