# Spec Delta — pbt-vitest-native-pbt

## Purpose

Evaluate and adopt Vitest 5.2+ native PBT recipes (random.draw, per-run seed forking, repeats) when stable.

## ADDED Requirements

### Requirement: Vitest native PBT SHALL be evaluated

Vitest 5.2+ native PBT features (random.draw, per-run seed forking) SHALL be evaluated and adopted if stable.

#### Scenario: Evaluation completed

- **WHEN** Vitest 5.2+ is stable
- **THEN** an evaluation document SHALL compare native PBT vs @fast-check/vitest
- **AND** the decision (adopt or keep current) SHALL be documented
- **Test:** Unit

### Requirement: If adopted, migration SHALL preserve existing properties

If Vitest native PBT is adopted, all existing properties SHALL be migrated without behavior change.

#### Scenario: Migration preserves behavior (conditional)

- **WHEN** native PBT is adopted
- **THEN** all 34+ properties SHALL pass with identical assertions
- **Test:** Integration
