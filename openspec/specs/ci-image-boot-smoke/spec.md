# ci-image-boot-smoke Specification

## Purpose

Documenta el contrato del job `image-boot-smoke` (artifact smoke test) como primer gate que consume el artifact del Stage 3: descarga
transfer-package, docker load sin rebuild, arranque contra Postgres/Floci, /health 503 aceptado, activación Opción B,
skip autorizado si no hay cambios server/shared.

## Requirements

### Requirement: Image boot smoke como primer gate que consume el artifact del Stage 3

El pipeline SHALL tener un job `image-boot-smoke` como primer gate de Stage 4 (POST-BUILD) que verifica que el tar del
Stage 3 es ejecutable.

#### Scenario: Activación Opción B

- **WHEN** el job se ejecuta
- **THEN** tiene `needs: [repo-discovery, build]` donde build es reusable workflow (build.yml via workflow_call)
- **AND** no hay polling ni trigger-divergence
- **AND** el artifact se descarga del mismo run con `actions/download-artifact`

#### Scenario: Descarga y carga del transfer-package

- **WHEN** el job se ejecuta
- **THEN** descarga `transfer-package` del run de Build del mismo commit
- **AND** ejecuta `docker load` (sin rebuild ni re-pull)

#### Scenario: Arranque contra Postgres/Floci

- **WHEN** el contenedor arranca
- **THEN** se levanta contra Postgres/Floci
- **AND** `/health` 503 (DB sin esquema) se acepta — el objetivo es el boot del artefacto, no el esquema

#### Scenario: Skip autorizado

- **WHEN** no hay cambios server/shared
- **THEN** el job se salta (skip autorizado)
- **AND** el agregador lo trata como passing (always())

### Requirement: Cableado al agregador

El job SHALL estar en `needs` de `postbuild-tests-complete` (verificar con `grep -n "image-boot-smoke:" .github/workflows/ci.yml`).

#### Scenario: Agregador

- **WHEN** se verifica el agregador
- **THEN** `image-boot-smoke` aparece en `needs` de `postbuild-tests-complete`
