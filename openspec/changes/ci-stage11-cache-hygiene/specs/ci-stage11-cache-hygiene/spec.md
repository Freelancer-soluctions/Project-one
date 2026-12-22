# Spec Delta

## Purpose

Purges old Actions caches, temp files, build caches (by event, not cron).

## ADDED Requirements

### Requirement: Old caches shall be purged

The system SHALL purge old Actions caches, temp files, and build caches.

#### Scenario: Purge runs

- **WHEN** a PR is closed
- **THEN** old caches are purged

### Requirement: Native eviction shall be relied upon

Native cache eviction (7 days unused / 10 GB) SHALL cover the rest.

#### Scenario: Native eviction

- **WHEN** caches expire naturally
- **THEN** they are evicted without manual intervention
