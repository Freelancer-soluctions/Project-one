# Spec Delta — pbt-jwt-roundtrip

## Purpose

Define Property-Based Testing invariants for JWT token operations (sign, verify, expiry) to ensure round-trip correctness, tamper resistance, and boundary handling under arbitrary inputs.

## ADDED Requirements

### Requirement: JWT sign-verify round-trip SHALL preserve payload

For any valid payload, signing and then verifying a JWT SHALL produce a payload deep-equal to the original.

#### Scenario: Round-trip preserves payload

- **WHEN** a JWT is signed with a valid payload and then verified with the same secret
- **THEN** the verified payload SHALL deep-equal the original payload
- **Test:** Unit

### Requirement: JWT verification SHALL reject tampered tokens

Modifying any character of a valid JWT SHALL cause verification to fail.

#### Scenario: Bit-flip rejection

- **WHEN** any single character of a valid JWT that changes the encoded data (tested positions exclude the trailing base64url padding character) is modified
- **THEN** verification SHALL throw or return an error
- **AND** it SHALL NOT return a valid payload
- **Test:** Unit

### Requirement: JWT expiry boundary SHALL be respected

A token SHALL be valid at `exp - 1s` and rejected at `exp + 1s` when the clock is controlled.

#### Scenario: Expiry boundary

- **WHEN** a token with a short expiry is verified 1 second before expiry
- **THEN** it SHALL be accepted
- **WHEN** verified 1 second after expiry
- **THEN** it SHALL be rejected
- **Test:** Unit

### Requirement: JWT SHALL reject algorithm confusion

Tokens using `none` or mismatched algorithms SHALL be rejected by verification.

#### Scenario: Algorithm confusion rejected

- **WHEN** a token is crafted with `alg: none` or a mismatched algorithm
- **THEN** verification SHALL reject it
- **AND** it SHALL NOT return a valid payload
- **Test:** Unit
