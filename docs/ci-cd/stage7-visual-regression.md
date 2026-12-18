# Stage 7 — Visual Regression (staging, advisory fase 1)

Cubre el change `ci-stage7-visual-regression`. Complementa la regresión visual
de Stage 4 (`docs/quality/visual-regression.md`, por PR sobre `client-dist`).
La baseline de Stage 7 es **propia de staging** y vive separada de la de Stage 4.

## 1. Job `quality-visual-regression`

- Vive en `.github/workflows/deploy.yml` (Stage 7), `needs: [stage7-testing-complete]`,
  `if: always()`, `timeout-minutes: 20`, `permissions: contents: read`.
- **Un solo job** (sin matriz) que recorre las páginas clave.
- **Renderer único**: contenedor pineado `mcr.microsoft.com/playwright:v1.65.1-noble`
  sobre `ubuntu-24.04`. El job verifica que `@playwright/test` instalado es
  `1.65.1`; si no coincide, falla (una baseline de otro entorno no es comparable).
- **Páginas clave** (`e2e/visual/stage7-visual-plan.mjs`):
  - Anónimo: `/signIn`, `/signUp`.
  - Autenticado: `/home` (admin `secrets.E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`).
- **Herramienta**: Playwright `toHaveScreenshot` (self-hosted). **Sin Chromatic/Percy**
  (no se suben capturas de staging a terceros).
- **Baseline staging**: `e2e/visual-baseline-staging/{slug}{-linux}.png`
  (`snapshotPathTemplate` del config). Separada de la baseline de Stage 4
  (`e2e/tests/visual/visual.spec.js-snapshots/`). Se genera solo dentro del
  mismo contenedor pineado:
  `npx playwright test --config=playwright.stage7-visual.config.js --update-snapshots`.

## 2. Precondición de datos deterministas

| Precondición       | Implementación                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Seed idempotente   | Step `Seed staging data (idempotent upsert, advisory)`: `npm --prefix apps/server run prisma-seed` (upsert) con `secrets.STAGING_DATABASE_URL` |
| Reloj fijo         | `page.clock.setFixedTime(new Date(FIXED_TIME_ISO))` en `beforeEach` (`2026-01-15T12:00:00.000Z`)                                               |
| Regiones dinámicas | `mask` con `time`, `[data-visual-dynamic]`, `.animate-pulse`                                                                                   |
| Animaciones off    | `animations: 'disabled'`, `caret: 'hide'`                                                                                                      |
| Target seguro      | `STAGING_URL` presente y distinta de `PROD_URL`                                                                                                |

`scripts/ci/stage7-visual-preconditions.mjs` evalúa la precondición y escribe
`e2e/visual-reports/stage7/preconditions.json`. Si falta la precondición, el
step de Playwright usa `continue-on-error: true` y el job reporta **ADVISORY**
en el job summary; no falla el agregador.

## 3. Threshold y fase advisory

- `threshold: 0.2` (tolerancia por canal) y `maxDiffPixels` con default **0.2**
  (override `vars.VISUAL_MAX_DIFF_PIXELS`). Calibrar tras las primeras corridas.
- **Advisory en fase 1**: el job corre siempre (no skip, para no teñir el
  agregador estricto `stage7-quality-complete`), el step visual lleva
  `continue-on-error: true` y el resultado se publica en el job summary. Un
  diff no bloquea el pipeline hasta calibrar `maxDiffPixels`.
- **Evidencia**: si el step visual falla (`steps.visual.outcome == 'failure'`) o
  el job falla, se sube `evidence-visual-regression-staging-<run_id>` con
  `e2e/visual-reports/stage7` (JUnit `junit-visual-staging.xml`, PNGs
  actual/expected/diff de Playwright, `preconditions.json`), retención 30 días.

## 4. Agregador

`stage7-quality-complete` (estricto, sin skips autorizados, modo
`stage7-quality`) tiene `needs: [quality-a11y-audit, quality-visual-regression]`.
`stage7-complete` incluye `stage7-quality-complete`. El release readiness report
trata la regresión visual como gate opcional hasta su promoción.

## 5. Promoción advisory → blocking y kill-switch

- **Owner**: frontend lead.
- **Deadline**: 2027-01-15.
- **Promoción**: tras calibrar `maxDiffPixels` con ≥5 corridas sin falsos
  positivos, quitar `continue-on-error` del step visual (y el upload pasa a
  `always()`), con el umbral fijado en `vars.VISUAL_MAX_DIFF_PIXELS`; el job
  pasa a bloquear el agregador.
- **Kill-switch (condicional)**: si staging no puede tener datos deterministas
  o no se justifica una segunda baseline, se elimina el job
  `quality-visual-regression` y se retira de `stage7-quality-complete.needs`;
  la regresión visual queda solo en Stage 4. Documentar la decisión en este
  archivo.
- **Variables**: `secrets.STAGING_DATABASE_URL` (seed), `secrets.STAGING_URL`,
  `secrets.PROD_URL`, `secrets.E2E_ADMIN_EMAIL/PASSWORD`,
  `vars.VISUAL_MAX_DIFF_PIXELS` (default `0.2`).

## 6. Pruebas

`scripts/ci/stage7-visual-regression.test.mjs` (`npm run test:scripts`):
baseline separada de Stage 4, `maxDiffPixels` default 0.2, reloj fijo +
máscaras + animaciones, ausencia de Chromatic/Percy, precondición advisory,
CLI no bloqueante, wiring del job (contenedor pineado, `continue-on-error`,
evidencia, agregador) y un único spec de Stage 7.
