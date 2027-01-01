# Spec Delta — smart-ordering-framework-limits

## Purpose

Document framework limitations and non-goals: per-test ordering (not supported), ML ordering (overkill), mutation×ordering (no Stryker hook), cross-workspace ordering (parallel jobs).

## ADDED Requirements

### Requirement: Framework limitations SHALL be documented

A documentation section SHALL explain why per-test ordering, ML ordering, mutation×ordering, and cross-workspace ordering are not implemented.

#### Scenario: Documentation exists

- **WHEN** a developer reviews the smart test ordering docs
- **THEN** they SHALL find a section explaining:
  - Per-test ordering: framework limitation (sort() is file-level)
  - ML ordering: overkill at current scale
  - Mutation × ordering: no Stryker hook, marginal benefit
  - Cross-workspace ordering: parallel jobs, out of sequencer scope
- **Test:** Unit
