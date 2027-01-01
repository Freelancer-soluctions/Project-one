# Spec Delta: ci-snapshot-vitest5-migration

## Purpose

Actualizar Vitest a v5.1.2+ y auditar la migración de snapshots (unawaited async assertions, pretty-format churn, .vitest/ artifact paths).

## ADDED Requirements

### Requirement: Vitest 5 upgrade

El proyecto SHALL actualizar a Vitest v5.1.2+ como prerequisito para VRT built-in y custom matchers.

#### Scenario: Upgrade successful

- **WHEN** se actualiza Vitest a v5.1.2+
- **THEN** todos los tests existentes SHALL pasar sin regresiones (incluyendo snapshots)
- **Test:** Integration

#### Scenario: Migration audit

- **WHEN** se actualiza a Vitest 5
- **THEN** SHALL verificarse: unawaited toMatchFileSnapshot/resolves ahora fallan, pretty-format replaces loupe (snapshots pueden cambiar), .vitest/ artifact paths
- **Test:** Integration

#### Scenario: Unawaited async snapshot assertion fails after upgrade

- **WHEN** un test llama `toMatchFileSnapshot` o `.resolves` sin `await` bajo Vitest 5
- **THEN** el test SHALL fallar; la auditoría verifica que no queda ningún test afectado sin corregir
- **Test:** Integration

### Requirement: Snapshot churn review

La migración SHALL incluir una revisión de snapshot churn (cambios en snapshots por pretty-format).

#### Scenario: Churn documented

- **WHEN** la migración se completa
- **THEN** los cambios en snapshots SHALL documentarse y revisarse antes de commit
- **Test:** Integration
