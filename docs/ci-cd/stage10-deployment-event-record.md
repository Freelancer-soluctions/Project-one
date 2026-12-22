# Stage 10 — Deployment Event Record

Change `cd-stage10-deployment-event-record`. **Bloqueante.** Implementa el
item 1 de la caja GOVERNANCE Stage 10 (§14.11 y diagrama §23.3): registra que
paso en produccion. No repite el Evidence manifest de Stage 7.

## 1. Reglas

- **Se escribe SIEMPRE**: el job usa `if: always()`, tambien en fallo, aborto
  (`cancelled`) y rollback (D1). Es el audit trail de produccion.
- **Deployments API** (D2): create con `required_contexts: []` y
  `auto_merge: false`.
- **Estados** (D3): `in_progress` al inicio → `success` o `failure`. Los
  deploys previos con exito del mismo entorno pasan a `inactive` cuando el
  nuevo tiene exito (incluido rollback exitoso).
- **Campos obligatorios** (D4): `startedAt`, `finishedAt`, `commitSha`,
  `previousDeploySha`, `digest`, `actor`, `strategy`, `stage9RecordRef`,
  `canaryAnalysisRun`, `iacPlanRef` (o `N/A`), `migrationExpandRef`,
  `smokeResult`, `finalResult`, `mark` (`none|rollback|roll-forward|hotfix`),
  `changeId` (PR/issue/run).
- **Procedencia condicional** (D5): `gh attestation verify` solo si el repo es
  publico o el plan es GitHub Enterprise Cloud. Si no (repo privado Free/Team),
  procedencia = digest + SHA-256 del manifiesto (`evidence-manifest.json`). Sin
  manifiesto en modo privado → FAIL (fail-closed).
- **Retencion** (D6): GitHub conserva los estados previos 90 dias (el estado
  actual permanece). Copia durable (artifact `evidence-stage10-deployment-event-record-<run_id>`,
  `retention-days: 90`) referenciando Stage 9 (archive) y Stage 11 (export).
- **Change record linkage** (D7): `changeId` (PR/issue) + `stage9RecordRef`
  dentro del record.
- **Un solo job** (D8): el record es una unidad atomica de audit trail.

## 2. Script gate

`scripts/ci/stage10-deployment-event-record.mjs`:

- Entradas (flags o env): `--repo` (`GITHUB_REPOSITORY`), `--outcome`
  (`STAGE10_DEPLOY_OUTCOME`: `success|failure|cancelled`), `--commit-sha`,
  `--previous-deploy-sha`, `--digest`, `--actor`, `--strategy`,
  `--stage9-record-ref`, `--canary-analysis-run`, `--iac-plan-ref`,
  `--migration-expand-ref`, `--smoke-result`, `--mark`, `--change-id`,
  `--started-at`, `--finished-at`, `--visibility` (`public|private|internal`),
  `--plan` (`free|team|enterprise-cloud`), `--manifest`,
  `--manifest-sha`, `--previous-deployment-id <id:state>` (repetible),
  `--environment`, `--dry-run`, `--now`, `--out`,
  `--archive-out`, `--stage11-export-ref`.
- Salida: reporte `kind: stage10-deployment-event-record` con `verdict`
  (`PASS|FAIL`), `state` (`success|failure`), `record`, `provenance`,
  `transitions`, `deployments`, `retention`, `durableCopy`, `warnings`,
  `errors`. Escribe ademas la copia durable (`kind:
stage10-deployment-event-record-durable` con `recordSha256`).
- Exit: 0 record escrito y estado `success`; 1 estado `failure`, FAIL de
  procedencia/campos o error de escritura; 2 error de uso.
- Fail-closed: campos obligatorios invalidos, outcome invalido, repo ausente,
  manifiesto ausente en modo privado o attestation fallida → FAIL. Si el
  deploy falla pero los campos son validos, el record se escribe igual con
  estado `failure`.

## 3. Job en `deploy.yml`

- `cd-stage10-deployment-event-record` (Stage 10 GOVERNANCE),
  `needs: [testing-production-smoke, cd-stage10-immutable-release]`,
  `if: always()`, `permissions: { contents: read, deployments: write,
attestations: read, actions: read }`, `timeout-minutes: 10`.
  - La tarea 1.1 cita `cd-stage10-production-smoke`; el job real de ese change
    en la topologia es `testing-production-smoke`.
- Descarga `evidence-release-readiness-<run_id>` (manifiesto), ejecuta el
  script y sube `evidence-stage10-deployment-event-record-<run_id>`
  (`retention-days: 90`).
- Agregador: membership declarada en `stage10-deploy-governance`
  (dueño `cd-stage10-deploy-aggregator-topology`). Sin enganche directo a
  `deploy-production.needs`.

## 4. Pruebas

`scripts/ci/stage10-deployment-event-record.test.mjs`: procedencia condicional
(publico, Enterprise Cloud, privado Free, visibilidad desconocida), manifiesto
SHA-256, manifiesto ausente, attestation ok/fallo; campos obligatorios,
mark invalido, fechas, commit SHA; Deployments API (`required_contexts: []`,
`auto_merge: false`); estados y transiciones (previeros `inactive` solo en
exito); retencion 90 d y copia durable; smoke success/failure/cancelled,
rollback, repo privado Free, campo faltante, dry-run, attestation fallida;
CLI dry-run success, failure, manifiesto por archivo, manifiesto ausente,
`previous-deployment-id`; wiring del job y membership en
`stage10-deploy-governance`.
