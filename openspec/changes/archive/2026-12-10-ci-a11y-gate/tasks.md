## 0. Systemic wiring (Stage 4 conventions)

- [x] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope (`repo-discovery.outputs.client`)
      en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
      Convención: `docs/ci-cd/stage4-wiring-conventions.md` §1 (incluye la conversión `SCOPED_TESTING_JOBS` Set→Map
      cuando el scope es `client`); este change la referencia.
- [x] 0.2 Especificar umbral exacto de falla (impactos axe: critical/serious ≥ 1 o total > umbral) + archivo de
      exclusiones con justificación y expiración.
- [x] 0.3 Activación: blocking desde el día 1 con baseline-ratchet (commitear `a11y-baseline.json` con violaciones
      conocidas; el gate falla si aparecen NUEVAS violaciones). Graduación: 0 violaciones críticas en ≥5 runs → quitar
      ratchet y cablear sin COE. NO advisory ciego (≥1 run es insuficiente para probar estabilidad).
- [x] 0.4 Consumir `client-dist` (ci.yml:3533/4764) para servir el build del frontend. Páginas autenticadas (`/home`) pendientes de fixtures de auth de navegador en `ci-security-functional` (dependencia); hoy solo se escanean `/signIn` y `/signUp`.
- [x] 0.5 Corregir ubicación de la dependencia (workspace e2e, no frontend) y wiring al agregador.
- [x] 0.6 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence): JSON de violaciones, `if: always()`.

## 1. Setup

- [x] 1.1 Instalar `@axe-core/playwright` en el workspace e2e (donde vive Playwright), no en el frontend.
- [x] 1.2 Configurar proyecto Playwright `a11y` con tags `wcag2a/aa` + `wcag21a/aa`.
- [x] 1.3 Definir páginas/rutas a escanear (home, formularios críticos).

## 2. CI

- [x] 2.1 Añadir job en Stage 4 (POST-BUILD, frontend) que corre el scan de a11y.
- [x] 2.2 Subir artifact de violaciones con `if: always()` (convención ci-test-evidence).

## 3. Verificación

- [x] 3.1 Verificar 0 violaciones críticas en el baseline.
- [x] 3.2 Verificar que los criterios WCAG 2.2 quedan para Stage 7.

## 4. Documentación

- [x] 4.1 Documentar tags, exclusiones y criterios manuales.
- [x] 4.2 `openspec validate ci-a11y-gate --strict`.
