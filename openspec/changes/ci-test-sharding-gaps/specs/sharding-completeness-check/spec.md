# Spec Delta — sharding-completeness-check

## Purpose

Post-merge completeness verification: assert that the union of shard test files equals the full suite.

## ADDED Requirements

### Requirement: Post-merge completeness SHALL be verified

After merging shard reports, the system SHALL verify that the union of shard test files equals the full suite.

#### Scenario: Complete merge passes

- **WHEN** all shard test files are present in the merged report
- **THEN** the completeness check SHALL pass
- **Test:** Integration

### Requirement: Incomplete merge SHALL fail

If any test file is missing from the merged report, the gate SHALL fail.

#### Scenario: Missing test file fails

- **WHEN** a test file is missing from the merged report
- **THEN** the gate SHALL fail
- **AND** it SHALL name the missing file
- **Test:** Integration
