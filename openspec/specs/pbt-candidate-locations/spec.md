# pbt-candidate-locations Specification

## Purpose

Catalog and implement Property-Based Testing for candidate locations in the repository that are NOT already covered by `ci-pbt-gaps-implementation`. Candidates already implemented (sanitizePrismaMessage, parseMentions, extractMentionIds, getSafePagination, RSVP model-based, JWT round-trip/tamper/expiry, mutation coordination, generator health) are excluded.

## Requirements

### Requirement: Catalog of PBT candidate locations (remaining)

The repository SHALL maintain a catalog of property-based testing candidates organized by layer and priority, excluding candidates already covered by `ci-pbt-gaps-implementation`.

#### Scenario: Utils candidates identified

- **WHEN** the catalog is reviewed
- **THEN** remaining high-priority utils (pickDirty, cn, generateRandomBarcode, currencyFormat) are listed with their invariants
- **Test:** Unit

#### Scenario: Parser candidates identified

- **WHEN** the catalog is reviewed
- **THEN** remaining parser candidate (getUserFromToken) is listed with its invariants
- **Test:** Unit

#### Scenario: Schema candidates identified

- **WHEN** the catalog is reviewed
- **THEN** all remaining Joi and Zod schemas (excluding stock and attendance) are listed with valid-accepts and invalid-rejects patterns
- **Test:** Unit

#### Scenario: Service and store candidates identified

- **WHEN** the catalog is reviewed
- **THEN** remaining state machines, time helpers, settings patch-display, and reducers are listed with their invariants
- **Test:** Unit

### Requirement: Remaining candidates SHALL be implemented as property tests

Each remaining candidate SHALL have a corresponding property test file following the `*.properties.unit.test.*` naming convention.

#### Scenario: Utils PBT implemented

- **WHEN** the change is complete
- **THEN** property tests exist for pickDirty, cn, generateRandomBarcode, and currencyFormat
- **Test:** Unit

#### Scenario: Schema PBT implemented

- **WHEN** the change is complete
- **THEN** property tests exist for remaining Joi and Zod schemas (excluding stock and attendance)
- **Test:** Unit

#### Scenario: Service and store PBT implemented

- **WHEN** the change is complete
- **THEN** property tests exist for time helpers, settings patch-display, authSlice, and settingsSlice
- **Test:** Unit
