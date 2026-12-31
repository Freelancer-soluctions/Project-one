# Spec Delta — ci-narrow-seed-factory

## Purpose

Define seed data and factory patterns for narrow integration tests, enabling tests against models with foreign key constraints (createdBy, etc.) by providing reference data (roles, users, eventTypes) and per-test entity factories.

## ADDED Requirements

### Requirement: Narrow globalSetup SHALL seed reference data

The narrow integration globalSetup SHALL execute `prisma/seed.ts` after `migrate deploy` to populate reference data (roles C01/C02/C03, admin user, eventTypes).

#### Scenario: Seed data available in tests

- **WHEN** a narrow integration test runs
- **THEN** roles, admin user (id=1), and eventTypes SHALL be available in the test database
- **AND** tests SHALL be able to reference `createdBy: 1` without FK violations
- **Test:** Integration

### Requirement: Narrow tests SHALL use factory helpers for per-test entities

Each narrow integration test SHALL use factory functions from `tests/narrow/factories.ts` to create per-test entities, avoiding manual seed data duplication.

#### Scenario: Factory creates valid entity

- **WHEN** a factory function is called with overrides
- **THEN** it SHALL create a valid entity in the test database
- **AND** it SHALL return the created entity with its ID
- **Test:** Integration
