# ci-aggregator-skip-authorization Specification

## Purpose

Hace que los aggregators de CI toleren skips autorizados de jobs con pre-condiciones inválidas o desactivados por diseño, sin bloquear el merge. También corrige el checkout faltante en 3 aggregators que causaba `MODULE_NOT_FOUND` en cada run.

## ADDED Requirements

### Requirement: Agregadores con checkout

Todo aggregator que ejecute `node scripts/ci/*.mjs` SHALL incluir un paso `actions/checkout` antes de ejecutar el script. Sin checkout, el script no existe en el runner y el aggregator falla con `MODULE_NOT_FOUND`.

#### Scenario: Aggregator con checkout

- **WHEN** un aggregator ejecuta `node scripts/ci/stage-aggregator-verdict.mjs`
- **THEN** el job SHALL tener un paso `actions/checkout` previo
- **AND** el script se ejecuta sin `MODULE_NOT_FOUND`

#### Scenario: Aggregator sin checkout (regresion)

- **WHEN** un aggregator no tiene `actions/checkout`
- **THEN** el script falla con `MODULE_NOT_FOUND`
- **AND** el aggregator reporta failure

### Requirement: Skip autorizado para jobs con pre-condicion invalida

Un job cuyo paso interno se omite porque su pre-condicion no se cumple (p. ej. base spec inválido para oasdiff) SHALL reportar `success` (porque el paso tiene `if: steps.base.outputs.exists == 'true'`), y el aggregator no falla porque el job termino en success. La autorizacion se hace verificando la pre-condicion en el step "Resolve base spec availability" y estableciendo `exists=false` -> el paso oasdiff se omite -> el job reporta success -> el aggregator no falla.

#### Scenario: Base spec invalido

- **WHEN** el base spec en `origin/main` tiene refs inválidos para oasdiff
- **THEN** el step "Resolve base spec availability" establece `exists=false`
- **AND** el paso oasdiff se omite (no se ejecuta)
- **AND** el job `api-breaking-changes` reporta success
- **AND** el aggregator `prebuild-quality-complete` no falla

#### Scenario: Base spec valido

- **WHEN** el base spec en `origin/main` es válido para oasdiff
- **THEN** el step "Resolve base spec availability" establece `exists=true`
- **AND** el paso oasdiff se ejecuta y el aggregator verifica su resultado

### Requirement: Skip autorizado para jobs desactivados por diseño

Un job desactivado por diseño (p. ej. `e2e` con `if: false`) SHALL tener su skip autorizado por el aggregator. La autorizacion se hace registrando el job en `DISABLED_JOBS` del aggregator correspondiente. Un job desactivado con `if: false` se salta en cada run, y el aggregator tolera el skip.

#### Scenario: Job desactivado

- **WHEN** un job tiene `if: false` (desactivado por diseño)
- **THEN** el job se salta en cada run
- **AND** el aggregator tolera el skip porque el job está en `DISABLED_JOBS`

#### Scenario: Job desactivado temporalmente

- **WHEN** un job se desactiva temporalmente (p. ej. `lockfile-audit` con `if: false` por hallazgos de npm audit)
- **THEN** el job se salta
- **AND** el aggregator tolera el skip porque el job está en `DISABLED_JOBS`
- **AND** el job se re-activa cuando los hallazgos se resuelvan

### Requirement: Skip autorizado para jobs con event-scoping

Un job que se salta por event-scoping (p. ej. `attest` en `pull_request`, `trivy` en `pull_request`) SHALL tener su skip autorizado por el aggregator para todos los eventos en los que el job se salta. Si el workflow agrega un nuevo trigger (p. ej. `workflow_dispatch`), el aggregator SHALL autorizar el skip para ese evento también.

#### Scenario: Nuevo trigger agregado

- **WHEN** `build.yml` agrega `workflow_dispatch` como trigger
- **THEN** `attest` se salta en `workflow_dispatch`
- **AND** el aggregator `build-security-complete` autoriza el skip para `workflow_dispatch`

### Requirement: CI_MINIMAL mode no bloquea merge

En modo `CI_MINIMAL=true`, los prebuild aggregators se saltan por diseño. El aggregator `build-complete` (ci.yml) SHALL tolerar el skip de `client-build`/`server-build` cuando `CI_MINIMAL=true`, para no bloquear el merge en modo minimal.

#### Scenario: PR con CI_MINIMAL=true

- **WHEN** `vars.CI_MINIMAL=true` y un PR tiene cambios en client/server
- **THEN** `prebuild-governance-complete`, `prebuild-quality-complete`, `prebuild-security-complete` se saltan
- **AND** `client-build`/`server-build` se saltan (porque dependen de los prebuild gates)
- **AND** `build-complete` autoriza el skip de `client-build`/`server-build` porque `CI_MINIMAL=true`
- **AND** el merge no se bloquea

### Requirement: Test de wiring de checkout

El repositorio SHALL tener un test automatizado que verifique que todo job en `.github/workflows/*.yml` que ejecuta `node scripts/ci/*.mjs` declare un paso `actions/checkout`. Esto previene regresiones del checkout faltante.

#### Scenario: Job sin checkout

- **WHEN** un job ejecuta `node scripts/ci/stage-aggregator-verdict.mjs` sin `actions/checkout`
- **THEN** el test falla
- **AND** el PR no se mergea

#### Scenario: Job con checkout

- **WHEN** un job ejecuta `node scripts/ci/stage-aggregator-verdict.mjs` con `actions/checkout`
- **THEN** el test pasa
