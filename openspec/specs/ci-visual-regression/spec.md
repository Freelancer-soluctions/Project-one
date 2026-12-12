# ci-visual-regression Specification

## Purpose

Visual regression del frontend en Stage 4 (POST-BUILD), con entorno fijo, baseline versionada y revisada en PR, threshold
anti-aliasing y target FP < 2%.

## Requirements

### Requirement: Visual regression en Stage 4

El pipeline SHALL ejecutar visual regression (Playwright `toHaveScreenshot`) sobre el frontend construido en Stage 4,
solo para el frontend.

#### Scenario: Ejecución

- **WHEN** el Stage 4 se ejecuta en un PR que toca el frontend
- **THEN** se ejecutan los tests de visual regression sobre el build del Stage 3
- **AND** la comparación es pixel-by-pixel contra la baseline

### Requirement: Entorno fijo

La ejecución SHALL correr en el mismo OS/navegador donde se generó la baseline (runner pineado).

#### Scenario: Entorno fijo

- **WHEN** se ejecutan los tests de visual regression
- **THEN** el runner es el mismo OS/navegador que la baseline
- **AND** los snapshots son consistentes entre corridas

### Requirement: Baseline versionada y revisada en PR

La línea base SHALL estar commiteada en git y los cambios a la baseline SHALL revisarse en el PR.

#### Scenario: Baseline en git

- **WHEN** se genera o actualiza la baseline
- **THEN** se commitea al repo y se revisa en el PR

### Requirement: Threshold anti-aliasing

La comparación SHALL usar un threshold configurado para tolerar diferencias de anti-aliasing.

#### Scenario: Threshold

- **WHEN** se compara un screenshot contra la baseline
- **THEN** se aplica el threshold configurado para anti-aliasing
- **AND** el target de falsos positivos es < 2%

### Requirement: Artifact de diffs en fallo

En fallo, SHALL subirse un artifact con los diffs visuales.

#### Scenario: Artifact de diffs

- **WHEN** un test de visual regression falla
- **THEN** se sube un artifact con los diffs para debugging

### Requirement: Activación blocking desde día 1

El gate SHALL ser blocking desde el día 1 (sin advisory ciego): baseline commiteada y revisada en el PR; el gate falla
ante cualquier diff vs baseline. Target FP<2% medido en ≥5 runs para mantener. 1 retry automático en CI para diffs por
anti-aliasing residual.

#### Scenario: Blocking desde día 1

- **WHEN** el gate se activa
- **THEN** cualquier diff vs baseline falla el job (blocking)
- **AND** el target FP<2% se mide en ≥5 runs para mantener

#### Scenario: Retry anti-aliasing

- **WHEN** un diff es por anti-aliasing residual
- **THEN** se aplica 1 retry automático en CI

### Requirement: Wiring al agregador postbuild-tests

El job `visual-regression` SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`, scope `client`), con tests `npm run test:scripts`.

#### Scenario: Wiring

- **WHEN** se añade el job al Stage 4
- **THEN** entra en `needs` de `postbuild-tests-complete`
- **AND** su path-scope se autoriza en `stage-aggregator-verdict.mjs` (modo `postbuild-tests`, scope `client`)
- **AND** los tests `npm run test:scripts` pasan

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
PNGs de diffs, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-visual-regression-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
