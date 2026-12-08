## Purpose

Visual regression del frontend en Stage 4 (POST-BUILD), con entorno fijo, baseline versionada y revisada en PR, threshold
anti-aliasing y target FP < 2%.

## ADDED Requirements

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

### Requirement: Activación con ramp de calibración de FP

El gate SHALL iniciar con un ramp corto (medir FP en ≥5 runs o ventana advisory de 1–2 semanas con fecha de caducidad)
antes del wiring. Criterio de graduación: FP<2% medido → quitar advisory y cablear sin COE. 1 retry automático en CI para
diffs por anti-aliasing residual.

#### Scenario: Ramp

- **WHEN** el gate se activa
- **THEN** mide FP en ≥5 runs consecutivos sin cambios de UI
- **AND** si FP<2% → se quita el advisory y se cablea sin COE

#### Scenario: Retry anti-aliasing

- **WHEN** un diff es por anti-aliasing residual
- **THEN** se aplica 1 retry automático en CI

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
PNGs de diffs, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-visual-regression-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
