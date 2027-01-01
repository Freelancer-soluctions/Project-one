# Spec Delta — ci-narrow-audit-fk

## Purpose

Define narrow integration tests for audit trail persistence (createdBy/updatedOn), foreign key enforcement (P2003 on invalid FK), and soft-delete state machine transitions (not-found/already-deleted/deleted) against a real PostgreSQL database.

## ADDED Requirements

### Requirement: Audit trail SHALL persist createdBy and timestamps

A narrow integration test SHALL verify that creating an entity via DAO persists `createdBy` and `createdOn` correctly, and that `updatedBy`/`updatedOn` are set on update.

#### Scenario: Audit fields persisted

- **WHEN** an entity is created with `createdBy: 1`
- **THEN** the persisted record SHALL have `createdBy = 1` and `createdOn` set
- **AND** after an update with `updatedBy: 1`, the record SHALL have `updatedBy = 1` and `updatedOn` set
- **Test:** Integration

### Requirement: Invalid foreign key SHALL produce P2003

A narrow integration test SHALL verify that creating an entity with a non-existent `createdBy` (or other FK) produces Prisma error P2003 against a real PostgreSQL database.

#### Scenario: FK violation

- **WHEN** an entity is created with `createdBy: 999999` (non-existent user)
- **THEN** the operation SHALL fail with Prisma error code P2003
- **AND** no record SHALL be persisted
- **Test:** Integration

### Requirement: Soft-delete state machine SHALL have three transitions

A narrow integration test SHALL verify that `softDeleteEventById` (or equivalent) correctly handles three states: not-found (entity doesn't exist), already-deleted (entity already soft-deleted), and deleted (successful soft delete).

#### Scenario: Not-found state

- **WHEN** soft delete is called for a non-existent ID
- **THEN** it SHALL return `{ status: 'not-found' }`
- **Test:** Integration

#### Scenario: Already-deleted state

- **WHEN** soft delete is called for an already soft-deleted entity
- **THEN** it SHALL return `{ status: 'already-deleted' }`
- **Test:** Integration

#### Scenario: Successful delete

- **WHEN** soft delete is called for an active entity
- **THEN** it SHALL return `{ status: 'deleted' }`
- **AND** the entity's `deletedAt` SHALL be set in the database
- **Test:** Integration
