# Spec Delta: ci-prepush-scoped-tests

## Purpose

Corregir el comportamiento del hook pre-push para que solo ejecute tests de archivos cambiados, sin hacer fallback a la suite completa cuando --changed falla por falta de DB o por 0 tests seleccionados.

## ADDED Requirements

### Requirement: DB availability check before tests

El script pre-push-tests.mjs SHALL verificar si PostgreSQL está disponible antes de ejecutar tests.

#### Scenario: DB available

- **WHEN** PostgreSQL está corriendo en localhost:5432
- **THEN** el script SHALL proceder a ejecutar tests de archivos cambiados
- **Test:** Integration

#### Scenario: DB not available

- **WHEN** PostgreSQL NO está corriendo en localhost:5432
- **THEN** el script SHALL skip los tests con aviso visible y salir con código 0 (no bloquear el push)
- **Test:** Integration

### Requirement: No fallback to full suite on DB error

El script SHALL NO hacer fallback a la suite completa cuando --changed falla por error de DB.

#### Scenario: --changed fails due to DB error

- **WHEN** `vitest run --changed origin/main` falla por PrismaClientInitializationError o similar
- **THEN** el script SHALL reportar el error y salir con código 1 (bloquear el push)
- **Test:** Integration

#### Scenario: --changed succeeds but 0 tests selected

- **WHEN** `vitest run --changed origin/main` ejecuta 0 tests (diff no detecta cambios testables)
- **THEN** el script SHALL skip con aviso (no fallback a suite completa)
- **Test:** Integration

### Requirement: Fallback only on valid 0-test result

El fallback a suite completa SHALL ocurrir solo cuando --changed ejecuta tests exitosamente pero el reporte JSON no se genera.

#### Scenario: Valid fallback

- **WHEN** `vitest run --changed origin/main` ejecuta tests exitosamente pero el reporte JSON no se genera
- **THEN** el script SHALL hacer fallback a la suite completa
- **Test:** Integration

#### Scenario: No false fallback

- **WHEN** `vitest run --changed origin/main` falla por cualquier razón (DB, timeout, error de código)
- **THEN** el script SHALL NO hacer fallback y propagar el error
- **Test:** Integration
