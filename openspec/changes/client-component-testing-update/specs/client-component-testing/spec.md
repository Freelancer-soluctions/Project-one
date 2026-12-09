## Purpose

Documentación de la colocación real de los component tests (Stage 2) y su desviación respecto a §23.3.

## ADDED Requirements

### Requirement: Colocación real

Los component tests SHALL documentar su colocación real en Stage 2 (`test-unit-client`) y la desviación respecto a §23.3.

#### Scenario: Colocación

- **WHEN** se ejecutan los component tests
- **THEN** corren en Stage 2 con sharding <5 min y safety gates
