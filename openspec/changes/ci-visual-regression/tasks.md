## 0. Systemic wiring (Stage 4 conventions)

- [ ] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope (`repo-discovery.outputs.client`)
      en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
      **Extensión requerida:** `SCOPED_TESTING_JOBS` es un `Set` con lógica fija `server||shared`; para jobs frontend
      (visual/a11y) convertir a `Map<job, areas[]>` (ej. `visual-regression → ['client']`) y añadir caso de test para skip por área cliente.
- [ ] 0.2 Precisar runner: `ubuntu-24.04` (o imagen fija) + Playwright version-pinned; documentar política de regeneración.
- [ ] 0.3 Consumir `client-dist` (ci.yml:3492/4030) para servir el build del frontend; datos deterministas (seed/fixture) para las páginas capturadas.
- [ ] 0.4 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): diffs PNG, `if: always()`.
- [ ] 0.5 Redefinir medición de FP: N corridas seguidas sin diff de UI; aceptar umbral concreto.
- [ ] 0.6 Activación: ramp corto con criterio de graduación — medir FP en ≥5 runs (o ventana advisory de 1–2 semanas
      con fecha de caducidad) antes del wiring; criterio de graduación: FP<2% medido → quitar advisory y cablear sin COE.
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
