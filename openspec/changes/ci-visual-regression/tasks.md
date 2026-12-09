## 0. Systemic wiring (Stage 4 conventions)

- [ ] 0.1 (condicionado a 0.6) Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope
      (`repo-discovery.outputs.client`) en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests
      `npm run test:scripts`. El refactor `SCOPED_TESTING_JOBS` Set→Map se implementa una sola vez en
      `ci-stage4-wiring-conventions` (owner único); este change lo referencia.
- [ ] 0.2 Precisar runner: `ubuntu-24.04` (o imagen fija) + Playwright version-pinned; documentar política de regeneración.
- [ ] 0.3 Consumir `client-dist` (ci.yml:3492/4030) para servir el build del frontend; datos deterministas (seed/fixture) para las páginas capturadas.
- [ ] 0.4 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): diffs PNG, `if: always()`.
- [ ] 0.5 Redefinir medición de FP: N corridas seguidas sin diff de UI; aceptar umbral concreto.
- [ ] 0.6 Activación: blocking desde día 1 (sin advisory ciego) — baseline commiteada y revisada en el PR; el gate
      falla ante cualquier diff vs baseline. Target FP<2% medido en ≥5 runs para mantener (no para activar).
      1 retry automático en CI para diffs por anti-aliasing residual.

## 1. Setup

- [ ] 1.1 Configurar proyecto Playwright `visual` (o tag `@visual`) con `toHaveScreenshot`.
- [ ] 1.2 Definir threshold anti-aliasing en playwright.config.
- [ ] 1.3 Generar baseline inicial en runner ubuntu-24.04 (pineado) y commitear.

## 2. CI

- [ ] 2.1 Añadir job en Stage 4 (POST-BUILD, frontend) que corre el subset visual.
- [ ] 2.2 Subir artifact de diffs con `if: always()` (convención ci-test-evidence).

## 3. Verificación

- [ ] 3.1 Verificar tasa de falsos positivos < 2%.
- [ ] 3.2 Verificar que la baseline se revisa en el PR.

## 4. Documentación

- [ ] 4.1 Documentar regeneración de baseline y threshold.
