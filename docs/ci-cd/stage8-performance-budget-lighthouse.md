# Stage 8 — Performance Budget Lighthouse (condicional frontend)

Cubre el change `ci-stage8-performance-budget-lighthouse`. Presupuesto de
performance del cliente en Stage 8 (movido desde Stage 7 QUALITY). Condicional:
solo frontend. **Warn hasta medir dispersión**; luego blocking.

## 1. Condición de ejecución

- Job `performance-lighthouse-budget` en `.github/workflows/deploy.yml`:
  - `needs: [stage7-complete]`, `runs-on: ubuntu-24.04`, sin matriz, timeout 20.
  - `if: ${{ always() && vars.FRONTEND_ENABLED == 'true' }}`.
  - Sin `FRONTEND_ENABLED=true` el job se salta y `stage8-performance-complete`
    (modo `stage8-performance` de `scripts/ci/stage-aggregator-verdict.mjs`)
    autoriza el skip como N/A (proyecto sin frontend).
  - Con `FRONTEND_ENABLED=true`, un skip o failure del job falla el agregador
    (fail-closed).
- `stage8-performance-complete.needs` incluye `performance-lighthouse-budget`.

## 2. Configuración LHCI

`apps/client/.lighthouserc.stage8.json`:

- Collect: build estático (`staticDistDir: "./dist"`), `numberOfRuns: 3`
  (mediana de 3–5 runs), preset desktop.
- **Categoría a11y OFF**: `onlyCategories: ["performance", "best-practices",
"seo"]` y `skipAudits: ["accessibility"]`. La a11y la cubre axe en Stage 7.
- **Assert por métrica** (no score gate): `largest-contentful-paint` (2500 ms),
  `total-blocking-time` (1000 ms), `total-byte-weight` (400000 B), con
  `aggregationMethod: "median-run"`. Nivel `warn` en la config para que LHCI
  salga 0 y el veredicto controle el bloqueo.
- Upload a **filesystem**: `e2e/performance-reports/lighthouse`.

## 3. Veredicto (warn hasta medir dispersión)

`scripts/ci/lighthouse-verdict.mjs` lee los LHR del upload y escribe
`e2e/performance-reports/lighthouse-verdict.json`:

- Mediana por métrica (LCP, TBT, total-byte-weight).
- Dispersión por métrica: `(max - min) / mediana`. La dispersión está medida si
  hay 3–5 runs y el spread de todas las métricas es `<= dispersionMax`
  (default 0.10), o si se fuerza con `vars.LIGHTHOUSE_DISPERSION_MEASURED=true`.
- Resultado:
  - métricas dentro de thresholds → `PASS` (exit 0).
  - métricas fuera y dispersión **no** medida → `WARN-ONLY` (exit 0, no bloquea).
  - métricas fuera y dispersión medida → `FAIL` (exit 1, bloquea).
  - sin reportes LHR → `FAIL` (fail-closed).
- Artefacto `evidence-performance-lighthouse-budget-<run_id>` (`if: always()`),
  retención 30 días: reportes HTML/JSON de LHCI + `lighthouse-verdict.json`.

## 4. Variables

| Nombre                           | Uso                                              |
| -------------------------------- | ------------------------------------------------ |
| `FRONTEND_ENABLED`               | `true` si el proyecto tiene frontend (condición) |
| `LIGHTHOUSE_LCP_MS`              | umbral LCP (default 2500)                        |
| `LIGHTHOUSE_TBT_MS`              | umbral TBT (default 1000)                        |
| `LIGHTHOUSE_MAX_BYTES`           | umbral total-byte-weight (default 400000)        |
| `LIGHTHOUSE_DISPERSION_MAX`      | spread máximo para considerar medida (0.10)      |
| `LIGHTHOUSE_DISPERSION_MEASURED` | `true` fuerza blocking tras medir dispersión     |

## 5. Pruebas

`scripts/ci/lighthouse-budget.test.mjs`: config (assert por métrica, mediana
3–5, filesystem, a11y off, sin score gate), veredicto (mediana, dispersión,
warn-only, blocking, override, fail-closed), lectura de LHR, CLI y wiring del
workflow/agregador.

## 6. Pendiente externo

La corrida real de Lighthouse CI (Chromium) no se ejecuta en este entorno
(task 2.1); la verificación es unitaria y estática.
