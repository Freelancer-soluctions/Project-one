# Stage 9 — Governance Gate (A → B → C, fail-closed)

Change `cd-stage9-governance-gate`. **Bloqueante**. Gate de gobernanza
pre-producción con orden fail-closed **A (automático) → B (humano) → C
(sellado)**.

## 1. Regla A → B → C

- **A** (automático): un FAIL bloquea. Si A falla, B no se solicita
  (`stageB.requested = false`) y C conserva el rechazo.
- **B** (humano): solo se pide si A pasó. Aprobador registrado, sin self-review
  (salvo excepción SoD registrada), digest+commit fijados antes del job,
  caducidad ≤7 días, SRB solo si riesgo alto, change request obligatorio.
- **C** (sellado): adjunta el `stage9-release-evidence-bundle` (índice) a la
  release en BORRADOR (`draftRelease=true`); Stage 10 la publica inmutable. Un
  rechazo se conserva en el bundle y bloquea.
- **Ruta de emergencia**: mismo gate con checklist reducido
  (`stageB.checklist = 'reduced'`) + post-revisión obligatoria
  (`postReviewRequired = true`).

## 2. Script

`scripts/ci/stage9-governance-gate.mjs` (`--phase a|b|c`, `--out-dir`):

- **A** (`phase-a.json`): secciones
  - `integrity`: SHA-256 de cada archivo del manifiesto Stage 7 y de los run
    records Stage 8 (`perf-run-record.json`, `baselineSha256`).
  - `link`: `commit` + `digest` del manifiesto y de los run records ==
    candidato (`--candidate-commit`, `--candidate-digest`).
  - `quality`: registro de Stage 4 (`analysisId` + `alert_status` + `commit`),
    sin API viva. Modo informativo → `INFORMATIVE` (no PASS, fail-closed).
  - `security`: sección `security` de `readiness.json` de Stage 7 (gates PASS;
    DAST High/Critical requiere waiver activo; Prowler advisory solo
    informado).
  - `releaseNotes`: Release Notes y CHANGELOG contienen la versión candidata
    (heading en CHANGELOG).
  - `policy`: plan de producción read-only (`terraform show -json`, sin
    acciones `delete`), task definition renderizada con imagen solo por digest
    (`@sha256:<64 hex>`), asociación WAF del ALB vía
    `configuration.expressions.references` y **prueba negativa obligatoria**
    del policy `wafv2-acl-arn`; si se aportan manifests reales, deben pasar.
  - `rollback`: Deployment event record (digest vigente + digest anterior
    retenido + attestation verificada); migraciones expand-only (destructiva
    exige waiver activo; fase `contract` es release aparte).
  - `codeFreeze`: ventana activa requiere excepción acotada con `approvedBy` y
    `reason` (≤14 días); se repite en Stage 10. También consume el
    `error-budget-state` de `cd-stage11-slo-error-budget` vía
    `--error-budget-state` (`STAGE9_ERROR_BUDGET_STATE_PATH`, default
    `stage9-evidence/error-budget-state.json`, fresco ≤24h): budget consumido
    > 100% bloquea cambios no P0/security; incidente >20% del budget exige
    > postmortem antes de más cambios.
  - `waivers`: ningún waiver vencido en el registro de Stage 7 (reusa
    `evaluateWaiverExpiry`).
  - `sod`: aprobador == autor exige excepción `sod-exception` registrada
    (owner, deadline, reason).
  - Clasificación de riesgo automática (`standard` | `high`, diseño propio):
    rutas auth/pagos/IAM/infraestructura/migraciones/ingress público, labels
    `risk:high`/`srb`/`security`/`breaking-change`, migración destructiva o
    ingress público → `high`.
- **B** (`phase-b.json`): si A no es PASS → FAIL y `approvalRequested=false`.
  Si A pasa y no hay approval record → FAIL `approvalRequested=true`. Con
  registro: exige `appro", approved`, `approver`, `actor`, digest+commit
  iguales al candidato, `changeRecord`, caducidad ≤7 días (`--approval-max-age-days`),
  `approver != actor` (triggerer), `approver != author` salvo `sodException`
  (owner/deadline/reason), `srbApproved=true` solo si riesgo alto.
- **C** (`release-evidence-bundle.json`, `kind:
stage9-release-evidence-bundle`): PASS solo con A y B PASS, `draftRelease`
  true y `releaseRef`; incluye commit, digest, versión, referencias, hashes
  SHA-256 de archivos, approvaciones, waivers y excepciones SoD. Si A o B
  fallan → bundle `rejected=true` con `rejectionReason` conservado.
- Exit 0 PASS, 1 FAIL, 2 error de uso.

## 3. Workflow

Job `cd-stage9-governance-gate` en `.github/workflows/deploy.yml`:

- `needs: [deploy-staging, stage9-testing, stage9-performance, stage9-security]`,
  `if: always()`, `timeout-minutes: 15`, `permissions: contents: read,
actions: read`.
- Descarga artifacts: acceptance record, release readiness, load gate evidence
  (perf run record), task definition staging, acceptance verification, security
  gate y compliance archive.
- Steps `Phase A` (fail-closed), `Phase B` (`if: always()`) y `Phase C`
  (`if: always()`, conserva rechazo), con entradas configurables por `vars`:
  `STAGE9_QUALITY_RECORD_PATH`, `STAGE9_TERRAFORM_PLAN_PATH`,
  `STAGE9_TASK_DEFINITION_PATH`, `STAGE9_DEPLOYMENT_RECORD_PATH`,
  `STAGE9_MIGRATIONS_PATH`, `STAGE9_CODE_FREEZE_PATH`,
  `STAGE9_INGRESS_MANIFEST_PATH`, `STAGE9_CANDIDATE_VERSION`,
  `STAGE9_RELEASE_NOTES_PATH`, `STAGE9_CHANGELOG_PATH`, `STAGE9_CHANGED_PATHS`,
  `STAGE9_LABELS`, `STAGE9_CHANGE_AUTHOR`, `STAGE9_APPROVER`,
  `STAGE9_APPROVAL_RECORD_PATH`, `STAGE9_RELEASE_DRAFT`, `STAGE9_RELEASE_REF`,
  `STAGE9_EMERGENCY`.
- Evidencia `evidence-stage9-governance-gate-<run_id>` (`if: always()`,
  retención 90 días).
- Agregador: `stage9-governance.needs = [cd-stage9-evidence-archive,
cd-stage9-governance-gate]`. El approval humano de
  `stage9-approval-gate.yml` (workflow_dispatch) alimenta la fase B.

## 4. Change request

Plantilla `.github/ISSUE_TEMPLATE/change-request.yml` (ID de cambio, riesgo,
enlace al rollback, excepción de freeze, SRB, ruta de emergencia), protegida al
final de `.github/CODEOWNERS` (last-match-wins, devops). Stage 9 autoriza el ID
y Stage 10 registra el despliegue contra él.

## 5. Pruebas

`scripts/ci/stage9-governance-gate.test.mjs`: fase A completa PASS y B
solicitada; A FAIL no solicita B; integridad/enlace; quality por registro
(informativo ≠ PASS); security readiness (DAST High sin waiver, Prowler
advisory); release notes/CHANGELOG; policy-as-code (plan destructivo, WAF
references, task definition por digest, prueba negativa WAF); rollback gate
(destructiva sin/con waiver, contract release aparte, digest no retenido);
code freeze; waivers/SoD; ruta de emergencia; clasificación de riesgo; fase B
(missing, self-review con/sin SoD, triggerer, caducidad >7 d, digest/commit
sin fijar, change request, SRB solo riesgo alto); fase C (draft, rechazo
conservado); CLI a/b/c; wiring del workflow, agregador, plantilla y
CODEOWNERS.
