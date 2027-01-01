# Spec Delta — ci-narrow-multicontainer

## Purpose

Support multiple Testcontainers (PostgreSQL + Redis) in narrow globalSetup for cache/pub-sub testing.

## ADDED Requirements

### Requirement: Narrow globalSetup SHALL support Redis container

When needed, globalSetup SHALL start a Redis container alongside PostgreSQL and provide `redisUrl` to tests.

#### Scenario: Redis container available

- **WHEN** a narrow test needs Redis
- **THEN** globalSetup SHALL start `redis:7-alpine` container
- **AND** provide `redisUrl` via inject
- **Test:** Integration

### Requirement: Multi-container support SHALL be conditional

Redis container SHALL only start when a test file requests it (via env flag or config).

#### Scenario: Conditional startup

- **WHEN** no narrow test needs Redis
- **THEN** the Redis container SHALL NOT start
- **AND** startup time SHALL remain unchanged
- **Test:** Unit
