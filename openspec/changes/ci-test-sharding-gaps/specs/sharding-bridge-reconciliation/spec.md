# Spec Delta — sharding-bridge-reconciliation

## Purpose

Reconcile the spec `ci-test-sharding` (requires fixed-name bridge job `test-unit-client-merge`) with the implementation (merge folded into `client-coverage`).

## ADDED Requirements

### Requirement: Bridge job spec SHALL match implementation

The spec requirement SHALL be renamed to reflect that the merge is folded into `client-coverage`. No separate bridge job SHALL be added.

#### Scenario: Spec and impl aligned

- **WHEN** the reconciliation is complete
- **THEN** the spec SHALL match the implementation
- **AND** no ambiguity SHALL remain about where merge happens
- **Test:** Unit
