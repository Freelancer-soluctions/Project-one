# Spec Delta — smart-ordering-shard-precedence

## Purpose

Document the ordering vs sharding precedence as an ADR, to be implemented when sharding is activated.

## ADDED Requirements

### Requirement: Shard × ordering precedence SHALL be documented

An ADR SHALL document that fail-first ordering applies within each shard (not across shards), and that shard assignment is hash-based (not duration-based) until sharding is activated.

#### Scenario: ADR exists

- **WHEN** the ADR is reviewed
- **THEN** it SHALL state: ordering applies within-shard, shard assignment is hash-based, duration-based split is deferred
- **AND** it SHALL reference the ci-test-sharding spec
- **Test:** Unit
