# Spec Delta: ci-snapshot-pr-diff

## Purpose

Generar un sticky PR comment con el diff de snapshots (.snap + inline) vs merge-base, listando entries added/modified/removed por componente.

## ADDED Requirements

### Requirement: Snapshot diff PR comment

El pipeline CI SHALL generar un sticky PR comment con el diff de snapshots (.snap e inline) comparado contra merge-base.

#### Scenario: Diff comment generated

- **WHEN** un PR modifica archivos que afectan snapshots (componentes o .snap files)
- **THEN** un sticky comment SHALL publicarse en el PR listando entries added/modified/removed por componente
- **Test:** Unit, Integration

#### Scenario: Comment updated on re-run

- **WHEN** el pipeline se re-ejecuta en el mismo PR
- **THEN** el comentario existente SHALL actualizarse (no crear duplicados)
- **Test:** Unit, Integration

#### Scenario: No snapshot changes

- **WHEN** un PR no modifica snapshots
- **THEN** no SHALL publicarse comentario de diff de snapshots
- **Test:** Unit, Integration

#### Scenario: Stale comment removed when changes disappear

- **WHEN** un push posterior elimina todos los cambios de snapshots de un PR que ya tenía sticky comment
- **THEN** el sticky comment existente SHALL eliminarse para no dejar un diff obsoleto
- **Test:** Unit, Integration

#### Scenario: Comment API failure does not block the job

- **WHEN** la API de GitHub rechaza publicar o eliminar el comentario (p. ej. token read-only en un fork)
- **THEN** el script registra un warning y termina con éxito; el pipeline no se bloquea
- **Test:** Unit

#### Scenario: Inline snapshots outside \*.ui.test.jsx are included

- **WHEN** un PR modifica un snapshot inline en un `*.unit.test.jsx` u otro `*.test.*`
- **THEN** la entry SHALL incluirse en el diff igual que las de `*.ui.test.jsx`
- **Test:** Unit, Integration

#### Scenario: Unhinted inline snapshots keep stable keys

- **WHEN** se añade un test nuevo antes de un snapshot inline sin hint
- **THEN** las entries existentes SHALL conservar su key (título del test + ordinal) y no aparecer como modified
- **Test:** Unit
