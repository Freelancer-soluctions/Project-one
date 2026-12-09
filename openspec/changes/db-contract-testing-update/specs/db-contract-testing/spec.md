## Purpose

Cubrir la caja de migraciones del Stage 4 y añadir coverage de integración.

## ADDED Requirements

### Requirement: Migraciones Stage 4

La caja de migraciones SHALL documentar DB vacía (migrate deploy + prisma diff --exit-code) + suite post-migrate + upgrade ENMASCARADO → Stage 6.

#### Scenario: Migraciones

- **WHEN** se ejecuta el stage de migraciones
- **THEN** se valida DB vacía + suite post-migrate

### Requirement: Coverage de integración

El suite de integración SHALL tener cobertura medida vía `check-coverage.mjs --type integration`.

#### Scenario: Coverage

- **WHEN** se mide cobertura de integración
- **THEN** se usa `--type integration`
