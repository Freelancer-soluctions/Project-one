## 0. Systemic wiring (Stage 4 conventions)

- [x] 0.1 (condicionado a 0.6) Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope
      (`repo-discovery.outputs.client`) en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests
      `npm run test:scripts`. Convención: `docs/ci-cd/stage4-wiring-conventions.md` §1 (incluye la conversión
      `SCOPED_TESTING_JOBS` Set→Map cuando el scope es `client`); este change la referencia.
- [x] 0.2 Precisar runner: `ubuntu-24.04` (o imagen fija) + Playwright version-pinned; documentar política de regeneración.
- [x] 0.3 Consumir `client-dist` (ci.yml:3502/4022) para servir el build del frontend; datos deterministas (seed/fixture) para las páginas capturadas.
- [x] 0.4 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): diffs PNG, `if: always()`.
- [x] 0.5 Redefinir medición de FP: N corridas seguidas sin diff de UI; aceptar umbral concreto.
- [x] 0.6 Activación: blocking desde día 1 (sin advisory ciego) — baseline commiteada y revisada en el PR; el gate
      falla ante cualquier diff vs baseline. Target FP<2% medido en ≥5 runs para mantener (no para activar).
      1 retry automático en CI para diffs por anti-aliasing residual.

## 1. Setup

- [x] 1.1 Configurar proyecto Playwright `visual` (o tag `@visual`) con `toHaveScreenshot`.
- [x] 1.2 Definir threshold anti-aliasing en playwright.config.
- [x] 1.3 Generar baseline inicial en runner ubuntu-24.04 (pineado) y commitear.

## 2. CI

- [x] 2.1 Añadir job en Stage 4 (POST-BUILD, frontend) que corre el subset visual.
- [x] 2.2 Subir artifact de diffs con `if: always()` (convención ci-test-evidence).

## 3. Verificación

- [x] 3.1 Verificar tasa de falsos positivos < 2%.
- [x] 3.2 Verificar que la baseline se revisa en el PR.

## 4. Documentación

- [x] 4.1 Documentar regeneración de baseline y threshold.

## 5. Verificación

- [x] 5.1 `openspec validate ci-visual-regression --strict`.
- [x] 5.2 `npm run test:scripts`.
