# Spec Delta — tia-ml-evaluation

## Purpose

Document the decision to NOT adopt ML-based test selection (Launchable/Meta PTS) and the rationale.

## ADDED Requirements

### Requirement: ML-based selection decision SHALL be documented

A documented evaluation SHALL compare ML-based selection (Launchable, Meta PTS) against the current approach (diff + history injection) and record the decision.

#### Scenario: Evaluation completed

- **WHEN** the evaluation is complete
- **THEN** a decision document SHALL exist in `docs/learning/` with pros/cons
- **AND** the decision SHALL be: do NOT adopt ML now (opacity + SaaS conflicts with portable-node-only design)
- **AND** revisit conditions SHALL be documented (selection ratio plateau >70%)
- **Test:** Unit

### Requirement: No ML dependency SHALL be added

No ML-based test selection dependency SHALL be added to the project.

#### Scenario: No ML dependency

- **WHEN** the change is complete
- **THEN** no ML-based test selection package SHALL be in package.json
- **Test:** Unit
