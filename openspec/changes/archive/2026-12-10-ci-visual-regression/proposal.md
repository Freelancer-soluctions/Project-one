## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) y §36.3.2 listan Visual Regression como gate de UI contra el frontend
construido. Playwright `test-snapshots` exige entorno fijo (mismo OS/navegador donde se generó la baseline) y commit de
la línea base revisada en el PR. Hoy no existe ningún job de visual regression en CI ni baseline versionada.

## What Changes

- **Job de Visual Regression en Stage 4 (POST-BUILD)**: Playwright `toHaveScreenshot` (o Chromatic/Percy), solo frontend,
  sobre el build del Stage 3.
- **Entorno fijo**: mismo OS/navegador que la baseline (runner ubuntu-24.04 pineado, no `ubuntu-latest`).
- **Baseline commiteada y revisada en el PR**: directorio de snapshots en git, cambios revisados en el PR.
- **Threshold anti-aliasing**: tolerancia configurada para evitar falsos positivos por anti-aliasing.
- **Target FP < 2%** (§36.7).
- **Artifact de diffs en fallo** para debugging.
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-visual-regression`: Visual regression del frontend (Playwright snapshots) en Stage 4, entorno fijo, baseline
  versionada/revisada en PR, threshold anti-aliasing, target FP < 2%.

### Modified Capabilities

- Ninguna.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.
- **Path-scoping frontend**: `repo-discovery.outputs.client`.
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Bootstrap compartido**: reutilizar el proyecto Playwright compilado una sola vez (overlap con ci-a11y-gate y
  ci-e2e-ephemeral-critical).

## Impact

- **`ci.yml`**: nuevo job en Stage 4 (frontend, depende del build).
- **Consumo del artefacto**: SHALL consumir `client-dist` (ci.yml:3502/4022), paralelo al patrón transfer-package.
- **Baseline images** commiteadas en el repo (directorio de snapshots).
- **Artifact de diffs** en fallo.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No añade a11y (change separado `ci-a11y-gate`).
- No toca las cajas SECURITY/QUALITY del Stage 4.

## Riesgos

- **Falsos positivos por anti-aliasing**: mitigado con threshold.
- **Baseline drift**: si el entorno cambia, regenerar baseline en un PR dedicado.
- **Costo de almacenamiento**: snapshots binarios en git; usar Git LFS si crecen.

## Dependencias

- Depende del build del frontend (Stage 3).
- Depende de Playwright browsers instalados en CI.
