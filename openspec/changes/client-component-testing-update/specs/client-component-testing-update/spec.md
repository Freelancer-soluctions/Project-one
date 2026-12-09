## Purpose

Actualización de component tests + sharding para Stage 4.

## ADDED Requirements

### Requirement: Component tests Stage 4

Los component tests SHALL documentar su actualización para Stage 4 (job en `postbuild-tests-complete.needs`, sharding <5 min, safety gates).

#### Scenario: Component tests

- **WHEN** se ejecutan los component tests en Stage 4
- **THEN** el job está en `postbuild-tests-complete.needs` y el sharding es <5 min
