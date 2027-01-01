# Spec Delta — ci-narrow-concurrency

## Purpose

Define Property-Based and concurrency testing at the narrow integration level (real database) for the ERP's critical invariants: stock oversell prevention, unique constraint enforcement under race conditions, and state transition consistency.

## ADDED Requirements

### Requirement: Stock oversell prevention under concurrency

A narrow integration test SHALL verify that 20 concurrent exit requests for 5 units of stock result in exactly 5 successes and 15 failures, with final quantity = 0 (never negative).

#### Scenario: Concurrent exits never oversell

- **WHEN** 20 concurrent `registerExit(quantity: 1)` calls are made against stock with quantity 5
- **THEN** exactly 5 SHALL succeed
- **AND** the remaining 15 SHALL fail with a constraint or business error
- **AND** the final stock quantity SHALL be 0 (never negative)
- **Test:** Integration

### Requirement: Unique constraint enforcement under concurrency

A narrow integration test SHALL verify that concurrent inserts with the same unique key result in exactly one success and the rest failing with Prisma error P2002.

#### Scenario: Duplicate invoiceNumber under concurrency

- **WHEN** 2 concurrent `create` calls are made with the same `providerId` + `invoiceNumber`
- **THEN** exactly 1 SHALL succeed
- **AND** the other SHALL fail with Prisma error code P2002
- **Test:** Integration

### Requirement: Vacation double-approval prevention

A narrow integration test SHALL verify that concurrent approval requests for the same vacation result in exactly one approval and one failure.

#### Scenario: Concurrent approval

- **WHEN** 2 concurrent `approve` calls are made for the same PENDING vacation
- **THEN** exactly 1 SHALL succeed (status → APPROVED)
- **AND** the other SHALL fail (optimistic lock or state check)
- **Test:** Integration
