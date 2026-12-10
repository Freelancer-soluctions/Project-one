## Purpose

Cubrir la caja de migraciones del Stage 4 y añadir coverage de integración.

## ADDED Requirements

### Requirement: Migraciones Stage 4

La caja de migraciones SHALL documentar DB vacía (migrate deploy + prisma diff --exit-code) + suite post-migrate + upgrade ENMASCARADO → Stage 6.

#### Scenario: Migraciones

- **WHEN** se ejecuta el stage de migraciones
- **THEN** se valida DB vacía + suite post-migrate

### Requirement: Cobertura de integración (solo recolección)

El suite de integración SHALL recolectar cobertura (c8/v8 via vitest --coverage, en proceso, no sobre la imagen) sin umbral absoluto propio (Fowler); la entrega a Sonar es el objetivo.

#### Scenario: Coverage

- **WHEN** se recolecta cobertura de integración
- **THEN** se genera un lcov en un reportsDirectory separado (sin thresholds)
