# Stage 11 — DORA Metrics Export

Change `cd-stage11-dora-export`. **Reporte, no bloquea merge.** El job debe
ejecutarse y notificar si falla.

## 1. Regla

Exporta las cinco métricas DORA vigentes (fuente: [dora.dev](https://dora.dev/))
desde el deploy history de producción (Stages 7-10):

1. **Change lead time**: primer commit del cambio → deploy exitoso en
   producción (mediana y media en horas).
2. **Deployment frequency**: deploys exitosos de producción por día y por
   semana.
3. **Failed deployment recovery time**: deploy fallido → recuperación
   (`recoveredAt` explícito o el siguiente deploy exitoso). Mediana y media en
   horas.
4. **Change fail rate**: deploys fallidos / total de deploys de producción
   (%).
5. **Deployment rework rate**: deploys no planificados (rework: `rework:
true`, `reworkOf`, o ref `hotfix/*`) / total (%).

Solo cuentan deployments de entorno `production` dentro de la ventana
(`--days`, default 30). Las cinco claves siempre están presentes; sin datos
quedan `null` / `0` con `sampleSize: 0`.

Se eliminó la nota "(AI/ML/LLM only)" del documento del pipeline (§26.1 y caja
Stage 11 de `docs/ci-cd/ci-cd-pipeline-empresarial.md`).

## 2. Script

`scripts/ci/dora-metrics-export.mjs`:

- `--history <file>` (contrato `deploy-history.json`: `{ deployments: [...] }`
  o lista; campos: `id`, `environment`, `status`, `firstCommitAt`,
  `deployedAt`, `ref`, `recoveredAt`, `rework`/`reworkOf`).
- `--github --repo owner/repo --token <token>`: recoge el deploy history de
  producción desde la API de GitHub (`deployments?environment=production`,
  statuses, fecha del commit).
- `--days` (default 30; o `DORA_WINDOW_DAYS`), `--now` (ISO, para tests),
  `--out-json` (default `dora-metrics/dora-metrics.json`), `--out-md`
  (default `dora-metrics/dora-metrics-summary.md`).
- Salida JSON: `kind: stage11-dora-export`, `source`, `window`, `metrics`
  (5 claves), `metricsPresent`, `allFivePresent`, `totals`, `verdict: REPORT`.
- Sale 1 si falta el history, es inválido o la API falla.

## 3. Workflow

`.github/workflows/dora-metrics.yml` (`schedule` semanal lunes 05:00 UTC +
`workflow_dispatch` con `days`):

- Job `dora-export`, `timeout-minutes: 15`, `permissions: contents: read,
issues: write`.
- `harden-runner`, `checkout` (sin credenciales persistidas), `setup-monorepo`.
- Ejecuta el export con `--github`, `--days` (`inputs.days ||
vars.DORA_WINDOW_DAYS || 30`).
- Abre o actualiza el issue mensual `[dora-metrics] YYYY-MM` con el resumen
  markdown.
- Sube `evidence-dora-metrics-<run_id>` (`if: always()`, 90 días).
- Step `Notify export failure` (`if: failure()`): abre o comenta el issue
  `[dora-metrics] export failed`.

## 4. Contrato de eventos de Stage 10

Los eventos de `cd-stage10-dora-capture` (contrato
`docs/ci-cd/stage10-dora-capture.md` §3, `contractVersion: "1.0"`) son la
fuente de this export: `dora.deploy.frequency`, `dora.deploy.lead_time`,
`dora.deploy.failed_change` y `dora.deploy.rework`, con la proyeccion
`deployHistoryEntry` (`id`, `environment`, `status`, `sha`, `ref`,
`deployedAt`, `firstCommitAt`, `recoveredAt`, `rework`, `reworkOf`).
`normalizeHistory` acepta ese formato sin cambios. Si faltan eventos, el
export reporta con `sampleSize` bajo; el deploy sigue siendo valido.

## 5. Pruebas

`scripts/ci/dora-metrics-export.test.mjs`: las 5 métricas presentes con
fixture (lead time, frecuencia, recovery, fail rate, rework rate); history
vacío; `recoveredAt` explícito y fallo sin recuperar; resumen con las 5
métricas; `--days`/`now` inválidos; recogida GitHub API con fetch mock;
CLI exit 0/1; wiring del workflow y nota eliminada del doc.
