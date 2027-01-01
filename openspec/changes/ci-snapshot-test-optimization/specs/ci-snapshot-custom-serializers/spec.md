# Spec Delta: ci-snapshot-custom-serializers

## Purpose

Implementar custom serializers (expect.addSnapshotSerializer) para strip volatile fields (ids, timestamps) en serialization time, reduciendo la dependencia de fixture freezing.

## ADDED Requirements

### Requirement: Custom serializer for volatile fields

El proyecto SHALL declarar custom serializers para strip volatile fields (ids, timestamps, random keys) en serialization time.

#### Scenario: Volatile fields stripped

- **WHEN** un componente renderiza con campos volátiles (ids, timestamps)
- **THEN** el snapshot SHALL no incluir esos campos (stripped por el serializer)
- **Test:** Unit

#### Scenario: Deterministic ids are kept

- **WHEN** un componente renderiza un id determinista (p. ej. `radix-:r0:`)
- **THEN** el snapshot SHALL conservarlo sin cambios (no es volátil)
- **Test:** Unit

#### Scenario: No serializer regression

- **WHEN** se agrega un custom serializer
- **THEN** los snapshots existentes SHALL no cambiar (solo se strippean campos volátiles)
- **Test:** Integration
