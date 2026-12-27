# Spec Delta: ci-unit-test-cache

## Purpose

Implementar transform-cache CI caching para Vitest, cacheando node_modules/.vite keyed on hashFiles('package-lock.json') con restore-keys, sin cachear results cache (que reordena tests).

## ADDED Requirements

### Requirement: Vite transform cache in CI

El pipeline CI SHALL cachear el directorio node_modules/.vite keyed on hashFiles('package-lock.json') con restore-keys.

#### Scenario: Cache hit

- **WHEN** el lockfile no cambió desde el último run
- **THEN** el cache de Vite transforms SHALL restaurarse, reduciendo tiempo de transformación
- **Test:** Integration

#### Scenario: Cache miss

- **WHEN** el lockfile cambió
- **THEN** el cache SHALL regenerarse y el nuevo cache se subirá
- **Test:** Integration

### Requirement: No results cache

El pipeline NO SHALL cachear el results cache de Vitest (que reordena tests y produce señal no-determinista).

#### Scenario: Results cache excluded

- **WHEN** se configura el cache en CI
- **THEN** el results cache (node_modules/.cache/vitest) SHALL excluirse del cache
- **Test:** Unit

### Requirement: Fix no-op exclude

La línea `exclude: node_modules/.cache/vitest` en setup-monorepo SHALL eliminarse o reemplazarse con una configuración válida (actions/cache no soporta `exclude`).

#### Scenario: Valid cache configuration

- **WHEN** se revisa la configuración de cache
- **THEN** no SHALL existir la propiedad `exclude` en actions/cache (que es no-op)
- **Test:** Unit
