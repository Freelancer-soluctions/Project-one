# Spec Delta — tia-shared-packages

## Purpose

Pre-add `packages/**` to the shared-path filter in repo-discovery so that creating a shared package automatically triggers full suite for both workspaces.

## ADDED Requirements

### Requirement: Shared package paths SHALL trigger full suite

The repo-discovery shared path filter SHALL include `packages/**` so that any change in a shared package runs the full suite for both client and server.

#### Scenario: Shared package change triggers full

- **WHEN** a file under `packages/**` changes
- **THEN** repo-discovery SHALL set `shared=true`
- **AND** both client and server TIA SHALL run full suite
- **Test:** Integration

### Requirement: Pattern SHALL be documented as latent

The `packages/**` pattern SHALL be documented as latent (activates when a shared package is created).

#### Scenario: Latent pattern documented

- **WHEN** a developer reviews the repo-discovery config
- **THEN** they SHALL find the `packages/**` pattern with a comment explaining it's latent
- **Test:** Unit

#### Scenario: No shared package present

- **WHEN** no `packages/` directory exists
- **THEN** the pattern SHALL have no effect
- **AND** repo-discovery SHALL work normally
- **Test:** Unit
