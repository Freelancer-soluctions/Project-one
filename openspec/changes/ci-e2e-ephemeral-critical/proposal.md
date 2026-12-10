## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) y Fowler (_Test Pyramid_) establecen que los E2E son la "segunda línea de
defensa": solo los recorridos críticos deben correr en el PR (rápido), y la regresión completa va al Stage 7. Hoy existe
`ci-e2e` como job completo pero permanece `if: false` (contrato fijado, activación fuera de alcance). No existe un
subset efímero de recorridos críticos que dé feedback temprano en el PR sin levantar toda la suite.

## What Changes

- **Job E2E efímero en Stage 4 (POST-BUILD)**: deploy efímero + ejecutar SOLO recorridos críticos (Playwright), con
  `trace: 'on-first-retry'` y artifact de traces en fallo.
- **Regresión completa → Stage 7**: el subset crítico NO duplica la regresión completa (que sigue en Stage 7).
- **Activación condicionada**: el subset crítico se activa en PRs; el job completo sigue `if: false` hasta que sea estable.
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-e2e-ephemeral-critical`: E2E efímero de recorridos críticos (Playwright) en Stage 4, con trace on-first-retry y
  artifact de traces, sin duplicar la regresión completa del Stage 7.

### Modified Capabilities

- Ninguna: `ci-e2e` (job completo, `if: false`) queda intacto; este change añade el subset crítico encima.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.
- **Consumo del artefacto**: SHALL consumir `transfer-package` (tar → `docker load`), mismo patrón que `image-boot-smoke`,
  con polling al run de Build y presupuesto testado. No "digest publicado" (eso es Stage 5).
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Flaky**: los security gates NO se cuarentenan (§23.3, protected paths).

## Impact

- **`ci.yml`**: nuevo job/step en Stage 4 que levanta el entorno efímero y corre el subset crítico de Playwright.
- **Artifact de traces** en fallo para debugging.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No activa el job `e2e` completo (sigue `if: false`).
- No añade visual regression ni a11y (changes separados).
- No toca las cajas SECURITY/QUALITY del Stage 4.

## Riesgos

- **Dependencia de infra efímera**: si no hay preview/ephemeral deploy, el subset no puede correr.
- **Duplicación de recorridos**: asegurar que el subset crítico no repita lo que ya cubre el Stage 7.

## Dependencias

- Depende de `ci-e2e` (contrato base: service container PG, projects array).
- Depende de infra de preview/ephemeral (docker-compose + docker load del transfer-package; Vercel/Qovery descartados, contexto AWS ECS Fargate).
