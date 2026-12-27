# Spec Delta: ci-snapshot-coverage-metric

## Purpose

Implementar métrica de % componentes snapshotted con ratchet gate, enumerando componentes y detectando snapshot assertions.

## ADDED Requirements

### Requirement: Snapshot coverage enumeration

El pipeline CI SHALL enumerar todos los archivos `*.ui.test.jsx` en `apps/client/src` (excluyendo `__tests__`, `__mocks__`, `__fixtures__`) y detectar cuáles tienen snapshot assertions (toMatchSnapshot/matchInlineSnapshot/matchFileSnapshot).

#### Scenario: Coverage enumerated

- **WHEN** el pipeline de snapshot hygiene se ejecuta
- **THEN** SHALL emitirse un reporte con el % de componentes snapshotted
- **Test:** Unit

#### Scenario: Own test utilities are excluded

- **WHEN** existen tests de matchers o serializers bajo `apps/client/src/test/`
- **THEN** no cuentan como componentes en el denominador ni en el numerador
- **Test:** Unit

#### Scenario: Comment-only mention is not coverage

- **WHEN** un test menciona `toMatchSnapshot` solo dentro de un comentario
- **THEN** no cuenta como snapshot assertion
- **Test:** Unit

#### Scenario: Coverage below ratchet

- **WHEN** el % de componentes snapshotted cae por debajo del ratchet floor
- **THEN** el gate SHALL fallar
- **Test:** Unit

### Requirement: Snapshot coverage ratchet

El % de componentes snapshotted SHALL tener un ratchet floor versionado en el script (no puede decrecer sin aprobación).

#### Scenario: Ratchet maintained

- **WHEN** el % de componentes snapshotted es >= ratchet floor
- **THEN** el gate SHALL pasar
- **Test:** Unit

#### Scenario: Ratchet violated

- **WHEN** el % de componentes snapshotted es < ratchet floor
- **THEN** el gate SHALL fallar con mensaje indicando el deficit
- **Test:** Unit
