# Visual regression (frontend) — Stage 4

> Gate de UI del Stage 4 (POST-BUILD INTEGRATE) definido por el change `ci-visual-regression`. Compara capturas
> Playwright `toHaveScreenshot` del frontend **construido** contra una baseline versionada y **bloquea el merge ante
> cualquier diff** que no venga de un cambio intencional revisado en el PR.

## 1. Alcance

- **Herramienta**: Playwright `toHaveScreenshot` (D1; sin Percy/Chromatic por ahora).
- **Artefacto**: se sirve `client-dist` (artifact de `client-build`) con `scripts/ci/serve-static.mjs`, sin rebuild.
- **Páginas**: `/signIn` y `/signUp` (públicas y deterministas). Las páginas autenticadas quedan fuera hasta que
  exista una fixture de datos determinista compartida (misma dependencia que `ci-a11y-gate`).
- **Viewport**: 1280×720, `deviceScaleFactor: 1`, `fullPage: true`.
- **Baseline**: `e2e/tests/visual/visual.spec.js-snapshots/*-linux.png`, commiteada en git.

## 2. Entorno fijo (D2)

La baseline se genera y se compara **solo** dentro de:

| Componente | Valor pineado                                |
| ---------- | -------------------------------------------- |
| Runner     | `ubuntu-24.04`                               |
| Contenedor | `mcr.microsoft.com/playwright:v1.65.1-noble` |
| Playwright | `@playwright/test` exacto `1.65.1`           |
| Navegador  | Chromium del contenedor                      |

El job verifica que la versión instalada de `@playwright/test` coincide con la del contenedor antes de comparar. Si
no coincide, falla de forma explícita: una baseline generada en otro OS/navegador no es comparable (Playwright añade
el sufijo `-linux` precisamente para impedir comparaciones cruzadas).

## 3. Threshold y retry (D4)

En `e2e/playwright.visual.config.js` y en cada `toHaveScreenshot`:

- `threshold: 0.2` — tolerancia por canal de color (default de Playwright, absorbe anti-aliasing).
- `maxDiffPixelRatio: 0.02` — hasta 2% de píxeles distintos sin fallar.
- `animations: 'disabled'` y `caret: 'hide'` — eliminan fuentes de no-determinismo.
- **1 retry automático en CI** (`retries: process.env.CI ? 1 : 0`) para anti-aliasing residual.

## 4. Medición de falsos positivos (target <2%)

Definición operativa: una corrida es **falso positivo** si el gate falla (tras el retry) sin que el PR haya cambiado
la UI de forma intencional. `FP rate = corridas falsas positivas / corridas totales`.

- El target `<2%` se **mide en ≥5 runs consecutivos** y sirve para **mantener** el gate, no para activarlo.
- Con ≥5 runs, cualquier FP aislado ya supera el 2%: la señal de alarma es cualquiera de estos patrones repetidos
  (fuente distinta de baseline, font fallback, animación no deshabilitada, dato dinámico).
- Evidencia local en el contenedor pineado (2026-12-09, previa al commit de baseline): **6/6 corridas sin diff = 0%
  de FP**. La medición real empieza en CI en el primer run del job.

## 5. Baseline: regeneración y revisión

**Regla**: la baseline solo cambia cuando el cambio de UI es intencional, en el **mismo PR** que lo causa, y el
diff de PNGs se revisa en el PR. Nunca se regenera para "hacer pasar" un cambio inesperado.

```bash
# 1) Build del frontend (o usar el artifact client-dist)
npm run build --workspace=apps/client

# 2) Instalar dependencias dentro del contenedor pineado (solo la primera vez por volumen)
docker run --rm -v "$PWD":/work -v p1-visual-nm:/work/node_modules \
  -v p1-visual-e2e-nm:/work/e2e/node_modules -w /work \
  mcr.microsoft.com/playwright:v1.65.1-noble bash -lc "npm ci --ignore-scripts"

# 3) Regenerar snapshots en el MISMO entorno del CI
docker run --rm -v "$PWD":/work -v p1-visual-nm:/work/node_modules \
  -v p1-visual-e2e-nm:/work/e2e/node_modules -w /work/e2e \
  mcr.microsoft.com/playwright:v1.65.1-noble bash -lc \
  "npx playwright test --config=playwright.visual.config.js --update-snapshots"

# 4) Revisar el diff de PNGs y commitear baseline + cambio de UI juntos
```

- No ejecutar `--update-snapshots` en Windows/macOS ni con `ubuntu-latest`: rompe la comparabilidad.
- Si se actualiza Playwright o la imagen, se regenera la baseline en un PR dedicado (el job falla primero por el
  chequeo de versión).
- Un diff inesperado se investiga; no se actualiza la baseline.

## 6. Ejecución local (solo verificación, no regeneración)

La baseline tiene sufijo `-linux`: ejecutar en Windows/macOS no encuentra snapshot comparable y falla. Para verificar
localmente, usar el mismo contenedor pineado del §5 (sin `--update-snapshots`):

```bash
docker run --rm -v "$PWD":/work -v p1-visual-nm:/work/node_modules \
  -v p1-visual-e2e-nm:/work/e2e/node_modules -w /work/e2e \
  mcr.microsoft.com/playwright:v1.65.1-noble bash -lc \
  "npx playwright test --config=playwright.visual.config.js"
```

## 7. Evidencia

El job sube `evidence-visual-regression-<run_id>` con `if: always()` y retención de 30 días (≤400), incluyendo
`visual-reports/junit-visual.xml` y los PNGs `actual`/`expected`/`diff` de Playwright. Convención completa en
[`test-evidence-convention.md`](./test-evidence-convention.md).

## 8. Límites

- Cobertura limitada a páginas públicas deterministas; auth/data requieren fixture compartida.
- Un gate visual no sustituye a11y, Lighthouse ni la revisión manual de diseño.
