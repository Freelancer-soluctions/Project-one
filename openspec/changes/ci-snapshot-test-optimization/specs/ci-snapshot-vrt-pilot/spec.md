# Spec Delta: ci-snapshot-vrt-pilot

## Purpose

Implementar Visual Regression Testing pilot con Playwright toHaveScreenshot (advisory -> blocking), siguiendo el patrón de calibración advisory->blocking ya establecido.

## ADDED Requirements

### Requirement: VRT pilot with Playwright

El pipeline E2E SHALL incluir un job de Visual Regression Testing con Playwright toHaveScreenshot para un subset de componentes críticos.

#### Scenario: VRT passes

- **WHEN** las screenshots coinciden con el baseline
- **THEN** el job SHALL pasar
- **Test:** E2E

#### Scenario: VRT fails

- **WHEN** las screenshots difieren del baseline
- **THEN** el job SHALL fallar con el diff de imágenes como artifact
- **Test:** E2E

### Requirement: VRT pilot reuses the existing calibrated VRT job

El VRT pilot SHALL reutilizar la infraestructura VRT existente: job `visual-regression` blocking con `toHaveScreenshot` sobre `client-dist`, baselines Linux en Docker y umbrales calibrados (`threshold: 0.2`, `maxDiffPixelRatio: 0.02`). Este cambio no crea un config ni un job advisory paralelo.

#### Scenario: VRT job failure blocks the pipeline

- **WHEN** el job `visual-regression` falla (screenshot distinta del baseline)
- **THEN** el pipeline SHALL bloquearse (job blocking ya calibrado)
- **Test:** E2E

#### Scenario: Baseline in Docker

- **WHEN** se ejecutan VRT tests
- **THEN** las baselines SHALL generarse y compararse en el mismo entorno Docker que CI (determinism)
- **Test:** E2E

#### Scenario: No parallel VRT config is added

- **WHEN** se inspeccionan los archivos de `e2e/` y `.github/workflows/ci.yml`
- **THEN** no existe un config ni un job VRT paralelo nuevo; solo se usa `playwright.visual.config.js` y el job `visual-regression`
- **Test:** Integration
