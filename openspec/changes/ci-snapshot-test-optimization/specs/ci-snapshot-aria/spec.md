# Spec Delta: ci-snapshot-aria

## Purpose

Implementar ARIA snapshots para a11y regression protection usando Playwright toMatchAriaSnapshot().

## ADDED Requirements

### Requirement: ARIA snapshot in e2e

El pipeline E2E SHALL incluir ARIA snapshots (accessibility tree) para componentes críticos.

#### Scenario: ARIA snapshot passes

- **WHEN** el accessibility tree del componente no cambió
- **THEN** el ARIA snapshot SHALL pasar
- **Test:** E2E

#### Scenario: ARIA snapshot fails

- **WHEN** el accessibility tree cambió (roles, labels, structure)
- **THEN** el ARIA snapshot SHALL fallar con el diff
- **Test:** E2E

### Requirement: ARIA snapshots stay advisory in this change

Los ARIA snapshots SHALL correr en modo advisory (`continue-on-error: true`) en este cambio. La promoción a blocking tras calibración queda fuera de alcance hasta completar la tarea 4.4 (seguimiento separado).

#### Scenario: Advisory mode does not block the pipeline

- **WHEN** un ARIA snapshot falla en el job `aria-snapshots`
- **THEN** el pipeline SHALL no bloquearse
- **Test:** E2E
