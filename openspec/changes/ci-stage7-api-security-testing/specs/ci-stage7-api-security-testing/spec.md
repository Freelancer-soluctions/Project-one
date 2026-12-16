# Spec Delta

## Purpose

API Security Testing (BOLA/BFLA dinámico + rate-limit burst) en Stage 7. Materializa el requirement "BOLA dinámico →
Stage 7" del spec ci-security-functional. Bloqueante desde día 1.

## ADDED Requirements

### Requirement: BOLA/BFLA dynamic authorization tests

The system SHALL have `security-api-authz-ab` job that executes authorization tests (BOLA/BFLA) against staging
using two accounts (A/B) with the same authorization matrix from Stage 4.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `security-api-authz-ab` job executes

#### Scenario: Job is blocking

- **WHEN** an authorization test fails (unauthorized access detected)
- **THEN** the job fails (fail-closed)

#### Scenario: Two accounts used

- **WHEN** the authorization tests run
- **THEN** they use two dedicated accounts (A/B) from the Stage 4 authorization matrix

#### Scenario: Matrix covers permitted and denied

- **WHEN** the authorization tests run
- **THEN** they verify both permitted (200) and denied (403) access for each role/endpoint combination

### Requirement: Rate-limit burst test

The system SHALL have `security-api-rate-limit-burst` job that executes a burst test with k6 on sensitive endpoints
(login, OTP, password reset) verifying 429 responses.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `security-api-rate-limit-burst` job executes

#### Scenario: Job is blocking

- **WHEN** no 429 response is received (rate limit not working)
- **THEN** the job fails (fail-closed)

#### Scenario: Sensitive endpoints tested

- **WHEN** the burst test runs
- **THEN** it tests login, OTP, and password reset endpoints

#### Scenario: k6 Counter + Threshold

- **WHEN** the burst test runs
- **THEN** it uses a custom k6 Counter that counts 429 responses and a Threshold (count>=1) to fail if no 429

#### Scenario: Not using http_req_failed

- **WHEN** the burst test runs
- **THEN** it does NOT rely on http_req_failed (which may not count 429 per k6 docs)

### Requirement: Rate-limit config parity precondition

The system SHALL verify that the rate-limit configuration of staging equals production before running the burst test.
If they differ, the test SHALL fail.

#### Scenario: Config parity verified

- **WHEN** the burst test runs
- **THEN** it first verifies staging and production rate-limit configs match

#### Scenario: Config mismatch blocks test

- **WHEN** staging and production rate-limit configs differ
- **THEN** the test fails (fail-closed) before running the burst

### Requirement: Isolated account and IP

The system SHALL use a dedicated account and IP for the burst test, executed at the FINAL step of the stage.

#### Scenario: Isolated execution

- **WHEN** the burst test runs
- **THEN** it uses a dedicated account/IP and runs last in the stage

### Requirement: Aggregator strict verdict

The system SHALL have both jobs in `stage7-security-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if authz fails

- **WHEN** the `security-api-authz-ab` job fails
- **THEN** the `stage7-security-complete` aggregator fails (fail-closed)

#### Scenario: Aggregator fails if rate-limit fails

- **WHEN** the `security-api-rate-limit-burst` job fails
- **THEN** the `stage7-security-complete` aggregator fails (fail-closed)
