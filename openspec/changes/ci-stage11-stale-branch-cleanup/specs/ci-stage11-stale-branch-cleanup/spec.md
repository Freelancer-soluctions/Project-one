# Spec Delta

## Purpose

Cleans up stale branches (>30 days inactive) with dry-run and protected-branch exclusion.

## ADDED Requirements

### Requirement: Auto-delete head branches setting shall be enabled

The repository SHALL enable "Automatically delete head branches" if not blocked by rulesets.

#### Scenario: Setting enabled

- **WHEN** Stage 11 is activated
- **THEN** the setting is enabled or blocked status is documented

### Requirement: Stale branches shall be cleaned up

Branches inactive >30 days SHALL be deleted via gh, excluding default, protected, release, and branches with open PRs.

#### Scenario: Cleanup runs

- **WHEN** the scheduled job fires
- **THEN** stale branches are deleted (dry-run first) with audit
