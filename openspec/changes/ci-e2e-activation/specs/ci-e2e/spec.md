## Purpose

Estado y ruta de activación del job `e2e` completo para Stage 4, con precedencia explícita frente a
`ci-e2e-ephemeral-critical` y la regresión completa en Stage 7.

## ADDED Requirements

### Requirement: Job e2e desactivado por defecto

El job `e2e` SHALL permanecer desactivado (`if: false`) hasta una activación explícita; su skip permanente
SHALL estar autorizado en el agregador (`DISABLED_JOBS['postbuild-tests']`) y el job SHALL seguir en
`needs` de `postbuild-tests-complete`.

#### Scenario: Desactivado

- **WHEN** se ejecuta el pipeline sin una decisión de activación
- **THEN** el job `e2e` se salta
- **AND** `postbuild-tests-complete` autoriza ese skip y no falla

### Requirement: Precedencia del subset crítico

El subset `@critical` de Stage 4 SHALL ser propiedad de `ci-e2e-ephemeral-critical`; el job `e2e` completo
NO SHALL activarse mientras ese subset cubra Stage 4, para no duplicar riesgo ni tiempo de PR.

#### Scenario: Precedencia

- **WHEN** `e2e-critical` está activo en Stage 4
- **THEN** `e2e` permanece desactivado
- **AND** no se ejecutan dos suites E2E sobre el mismo cambio

### Requirement: Regresión completa en Stage 7

La regresión E2E completa (casos negativos, validaciones, responsive y módulos secundarios) SHALL
pertenecer a Stage 7, no a Stage 4.

#### Scenario: Regresión

- **WHEN** se necesita la regresión E2E completa
- **THEN** se ejecuta en Stage 7 sobre el entorno desplegado
- **AND** Stage 4 solo ejecuta los happy paths `@critical`

### Requirement: Ruta de activación documentada

La activación del job `e2e` SHALL estar documentada con sus cambios exactos: quitar `if: false`, retirarlo
de `DISABLED_JOBS`, aplicar la cláusula TIA (diff-scoped + guard D7) y ajustar path-scope/agregador con
tests.

#### Scenario: Activación

- **WHEN** se decide activar el job `e2e`
- **THEN** se aplican los pasos documentados en `docs/ci-cd/e2e-activation.md`
- **AND** el agregador deja de autorizar su skip y `npm run test:scripts` pasa
