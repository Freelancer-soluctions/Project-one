# Spec Delta — tia-forcererun-triggers

## Purpose

Add `forceRerunTriggers` for Prisma fixtures and fs-read files to mitigate the blind spot of `--changed` (non-literal dynamic imports, fs-read files).

## ADDED Requirements

### Requirement: forceRerunTriggers SHALL include fixture patterns

Both workspace Vitest configs SHALL add fixture/prisma patterns to `forceRerunTriggers`.

#### Scenario: Fixtures force rerun

- **WHEN** a Prisma schema or fixture file changes
- **THEN** all tests SHALL rerun (not just affected ones)
- **AND** the change SHALL be documented in the config
- **Test:** Unit

### Requirement: Local parity with shared-path logic

`forceRerunTriggers` SHALL mirror the shared-path logic in repo-discovery (prisma/\*\*, fixtures).

#### Scenario: Parity maintained

- **WHEN** repo-discovery marks `shared=true` for prisma changes
- **THEN** `forceRerunTriggers` SHALL also trigger full rerun
- **Test:** Unit

#### Scenario: No triggers configured runs normally

- **WHEN** forceRerunTriggers is empty
- **THEN** TIA SHALL run normally (no forced rerun)
- **Test:** Unit
