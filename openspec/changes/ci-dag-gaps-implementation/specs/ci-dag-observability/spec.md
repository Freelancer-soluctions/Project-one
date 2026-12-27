# Spec Delta: ci-dag-observability

## Purpose

Implementar observabilidad del DAG del pipeline CI con reporte de critical path y duration budget por tier, para base de optimización.

## ADDED Requirements

### Requirement: Critical path report in ci-complete

El job `ci-complete` SHALL generar un reporte de critical path (cadena de jobs más larga) y duración por tier.

#### Scenario: Report generation

- **WHEN** ci-complete se ejecuta
- **THEN** SHALL generar un reporte con el critical path y la duración de cada tier (prebuild, build, postbuild)
- **Test:** Integration

#### Scenario: Report format

- **WHEN** se genera el reporte
- **THEN** SHALL incluir: nombre del critical path, duración total, duración por tier, y jobs en el critical path
- **Test:** Integration

### Requirement: PR comment with report

El reporte de critical path SHALL publicarse como comentario en el PR.

#### Scenario: PR comment

- **WHEN** el pipeline corre en un PR
- **THEN** un comentario con el reporte de critical path SHALL publicarse en el PR
- **Test:** Integration

#### Scenario: Comment update

- **WHEN** el pipeline se re-ejecuta en el mismo PR
- **THEN** el comentario existente SHALL actualizarse (no crear duplicados)
- **Test:** Integration

### Requirement: Duration budget threshold

El reporte SHALL comparar la duración actual contra un budget configurable por tier.

#### Scenario: Budget exceeded

- **WHEN** la duración de un tier excede el budget configurado
- **THEN** el reporte SHALL marcar el tier como "over budget" con la diferencia
- **Test:** Integration

#### Scenario: Budget within range

- **WHEN** la duración de un tier está dentro del budget
- **THEN** el reporte SHALL marcar el tier como "within budget"
- **Test:** Integration
