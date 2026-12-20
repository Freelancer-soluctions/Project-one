# Stage 10 — DORA Capture

Change `cd-stage10-dora-capture`. **Advisory desde dia 1.** Implementa el item
3 de la caja GOVERNANCE Stage 10 (§14.11 y diagrama §23.3): **emite** eventos
DORA. No calcula metricas ni exporta (eso es Stage 11,
`cd-stage11-dora-export`).

## 1. Reglas

- **Solo emite eventos** (D1): no calcula metricas ni exporta.
- **Insumos** (D2): frecuencia (un evento por deploy), lead time (commit ->
  deploy, con SHA del deploy anterior), cambio fallido y retrabajo (marcas
  `rollback`/`hotfix` del record).
- **Job separado** (D3): `cd-stage10-dora-capture` con `if: always()`, sin
  mezclarse con `cd-stage10-deployment-event-record` (atomicidad D8 del
  record).
- **Advisory** (D4): la emision no bloquea el release. El job es best-effort:
  siempre exit 0; los fallos se reportan como warning.

## 2. Script

`scripts/ci/stage10-dora-capture.mjs`:

- Entradas: `--record <file>` (o `STAGE10_DORA_RECORD`, default
  `stage10-reports/deployment-event-record.json`), `--deployment-id`,
  `--environment` (default `production`), `--now`, `--out` (default
  `stage10-reports/dora-capture.json`), `--events-out` (default
  `stage10-reports/dora-events.json`).
- Acepta el reporte de `stage10-deployment-event-record` (con `.record`) o el
  record directo.
- Salida: reporte `kind: stage10-dora-capture` con `verdict` (`PASS` |
  `ADVISORY`), `advisory: true`, `contractVersion`, `events`, `eventCount`,
  `deployHistoryEntry`, `warnings`, `errors`; y archivo de eventos
  `kind: stage10-dora-events` con `events` y `deployHistoryEntry`.
- Exit: 0 `PASS` o `ADVISORY` (siempre, D4); 2 si no se puede escribir el
  reporte.
- Fail-soft: record ausente, JSON invalido o campos invalidos → `ADVISORY`
  con warning, exit 0.

## 3. Contrato de eventos para Stage 11 (task 1.3)

Version `CONTRACT_VERSION = "1.0"`. Fuente:
`stage10-deployment-event-record`. Campos comunes de cada evento:
`contractVersion`, `source`, `emittedAt`, `deploymentId`, `environment`,
`changeId`, `sha`, `previousSha`, `deployedAt`.

| Tipo                        | Cuando se emite                                               | Campos extra                                                     |
| --------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| `dora.deploy.frequency`     | Siempre (un evento por deploy)                                | `finalResult`, `mark`, `strategy`, `digest`, `actor`, `changeId` |
| `dora.deploy.lead_time`     | Siempre (timestamps crudos, sin calcular)                     | `commitAt` (puede ser `null`), `previousSha`, `finalResult`      |
| `dora.deploy.failed_change` | `finalResult === "failure"` o `mark` es rollback/roll-forward | `finalResult`, `mark`, `failedAt`, `smokeResult`                 |
| `dora.deploy.rework`        | `mark === "rollback"` o `mark === "hotfix"`                   | `mark`, `reworkOf` (= `previousSha`), `finalResult`              |

`deployHistoryEntry` proyecta el deploy al formato `deploy-history.json` que
Stage 11 normaliza (`normalizeHistory`): `id`, `environment`, `status`
(`success|failed`), `sha`, `ref`, `deployedAt`, `firstCommitAt` (`null` si
falta `commitAt`), `recoveredAt` (fecha del rollback, si `mark=rollback`),
`rework` (booleano), `reworkOf`, `previousSha`, `mark`, `changeId`.

Stage 11 (`cd-stage11-dora-export`) consume estos eventos sin cambiar su
calculo: agrega `deployments` desde `deployHistoryEntry` (o transforma
`dora.deploy.*` a ese mismo formato). Si faltan eventos, Stage 11 exporta con
huecos (`sampleSize` bajo); el deploy sigue siendo valido (§14.11).

## 4. Job en `deploy.yml`

- `cd-stage10-dora-capture` (Stage 10 GOVERNANCE),
  `needs: [cd-stage10-deployment-event-record]`, `if: always()`,
  `permissions: { contents: read }`, `timeout-minutes: 5`.
- Descarga `evidence-stage10-deployment-event-record-<run_id>`, ejecuta el
  script con `continue-on-error: true` y sube
  `evidence-stage10-dora-capture-<run_id>` (`if: always()`, 90 dias).
- Agregador: membership declarada en `stage10-deploy-governance`
  (dueno `cd-stage10-deploy-aggregator-topology`). Sin enganche directo a
  `deploy-production.needs`.

## 5. Pruebas

`scripts/ci/stage10-dora-capture.test.mjs`: contrato versionado y tipos;
extraccion del record (reporte o record directo); frecuencia y lead_time en
exito; lead_time con `commitAt` ausente (warning); failed_change en fallo;
rollback (failed_change + rework); hotfix (rework); roll-forward
(failed_change); record ausente/invalido; compatibilidad con
`normalizeHistory` de Stage 11; smoke de `evaluateCapture`; `ADVISORY` sin
bloquear; CLI exito, record ausente, JSON invalido, `STAGE10_DORA_RECORD`;
wiring del job en `deploy.yml` y membership en `stage10-deploy-governance`.
