# Spec Delta — ci-narrow-isolation

## Purpose

Define test isolation strategy for narrow integration tests to prevent cross-test contamination when multiple test files run against the same database, including fileParallelism control and TRUNCATE-based cleanup.

## ADDED Requirements

### Requirement: Narrow config SHALL disable file parallelism

The narrow Vitest config SHALL set `fileParallelism: false` to prevent concurrent test files from corrupting shared database state.

#### Scenario: Sequential file execution

- **WHEN** multiple narrow test files exist
- **THEN** they SHALL execute sequentially (not in parallel)
- **AND** no two files SHALL access the same table concurrently
- **Test:** Integration

### Requirement: Narrow tests SHALL use TRUNCATE for cleanup

Each narrow test SHALL use `TRUNCATE ... RESTART IDENTITY CASCADE` in `beforeEach` (or `beforeAll`) to reset tables, excluding `_prisma_migrations`.

#### Scenario: Clean state between tests

- **WHEN** a narrow test starts
- **THEN** all application tables SHALL be empty (except reference seed data)
- **AND** identity sequences SHALL be reset
- **Test:** Integration

### Requirement: Per-worker database pattern SHALL be documented

The narrow config and docs SHALL document the per-worker database pattern (using `VITEST_POOL_ID`) for future scaling when the suite exceeds ~10 test files.

#### Scenario: Pattern documented

- **WHEN** a developer needs to scale the narrow suite
- **THEN** they SHALL find documentation for the per-worker DB pattern in `docs/quality/testing-architecture.md`
- **Test:** Unit
