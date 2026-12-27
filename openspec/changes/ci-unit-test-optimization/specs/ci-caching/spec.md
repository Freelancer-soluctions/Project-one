# Spec Delta: ci-caching (MODIFIED)

## MODIFIED Requirements

### Requirement: Vitest root-level caching

The composite action SHALL cache the root-level shared tooling cache directory (`node_modules/.cache`) with `actions/cache@v5` so unaffected Vitest runs are faster, EXCEPT the Vitest results cache (`node_modules/.cache/vitest`) which SHALL be excluded to avoid non-deterministic test ordering in CI.

#### Scenario: Vitest cache via actions/cache

- **WHEN** `actions/cache@v5` runs for the tooling cache
- **THEN** `node_modules/.cache` (root-level — npm hoists dependencies) is cached with a key derived from `hashFiles('package-lock.json')`
- **AND** a restore-keys fallback recovers a partial cache when the lockfile changes
- **AND** `node_modules/.cache/vitest` (results cache) SHALL NOT be cached — it reorders tests producing non-deterministic CI signal

#### Scenario: Cache path scoped

- **WHEN** the cache path is configured in setup-monorepo
- **THEN** the path SHALL be narrowed to specific subdirectories (e.g., `node_modules/.cache` excluding `vitest/`) or use explicit subpath list
- **AND** `exclude:` SHALL NOT be used (actions/cache does not support it — no-op)

- **Test:** Unit
