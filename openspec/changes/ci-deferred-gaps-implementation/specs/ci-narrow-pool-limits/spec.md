# Spec Delta — ci-narrow-pool-limits

## Purpose

Pin `connection_limit` in the narrow test DATABASE_URL for deterministic connection pool behavior.

## ADDED Requirements

### Requirement: Narrow test DATABASE_URL SHALL include connection_limit

The globalSetup SHALL append `?connection_limit=5` to the database URL for deterministic pool behavior.

#### Scenario: Pool limit pinned

- **WHEN** narrow tests run
- **THEN** the DATABASE_URL SHALL include `connection_limit=5`
- **AND** pool exhaustion SHALL be deterministic
- **Test:** Integration

#### Scenario: Pool limit missing fails

- **WHEN** connection_limit is not set in DATABASE_URL
- **THEN** the test suite SHALL fail with a clear error
- **Test:** Integration

### Requirement: Pool limit SHALL be documented

The connection_limit value and its rationale SHALL be documented in the narrow testing docs.

#### Scenario: Pool limit documented

- **WHEN** a developer reviews narrow testing docs
- **THEN** they SHALL find the connection_limit value and rationale
- **Test:** Unit
