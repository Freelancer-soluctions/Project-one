# Spec Delta — pbt-component-props

## Purpose

Generate valid prop combinations for React components with fast-check + RTL, verifying a11y invariants (exactly one h1, all buttons named, etc.).

## ADDED Requirements

### Requirement: Component prop combinations SHALL be tested with PBT

At least 3 critical UI components SHALL have property tests generating valid prop combinations and asserting a11y invariants.

#### Scenario: Component props generated

- **WHEN** a component prop PBT runs
- **THEN** fast-check SHALL generate valid prop combinations
- **AND** RTL SHALL render the component
- **AND** a11y invariants SHALL be asserted (e.g., exactly one h1, all buttons named)
- **Test:** Integration

#### Scenario: Invalid prop combination fails

- **WHEN** fast-check generates an invalid prop combination
- **THEN** the component SHALL handle it gracefully (no crash)
- **AND** the property SHALL fail if an a11y invariant is violated
- **Test:** Integration

### Requirement: Component prop PBT SHALL be colocated

Component prop PBT files SHALL follow the `*.properties.unit.test.*` naming convention.

#### Scenario: Naming convention followed

- **WHEN** a component prop PBT is created
- **THEN** it SHALL be named `*.properties.unit.test.jsx` (or .tsx)
- **AND** it SHALL be placed in `src/properties/` or colocated with the component
- **Test:** Unit
