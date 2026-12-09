## Purpose

Activación/actualización del job `e2e` para Stage 4.

## ADDED Requirements

### Requirement: Job e2e

El job `e2e` SHALL documentar su activación (recorridos críticos) y relación con `ci-e2e-ephemeral-critical`.

#### Scenario: Activación

- **WHEN** se activa el job `e2e`
- **THEN** corre recorridos críticos y delega regresión completa a Stage 7
