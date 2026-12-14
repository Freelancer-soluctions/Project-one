# Change: cd-stage6-drift-detection

## Tasks

### 1. Aggregator mode (owned by S1 — S2 only appends)

- [x] 1.1 Verify mode `stage6-security` exists in `scripts/ci/stage-aggregator-verdict.mjs` (created by S1). If not, create it (fallback). → existe (creado en S1); S2 no lo modifica.
- [x] 1.2 Run `openspec validate cd-stage6-drift-detection --strict` and confirm no errors. → válido.

### 2. Drift detection script

- [x] 2.1 Create `scripts/ci/infrastructure-drift-detection.mjs` (testable module) with exit code parsing (0 = no drift, 1 = error, 2 = drift) and plan JSON parsing (`terraform show -json <planfile>` → `resource_drift[]` + `resource_changes[]` con `change.actions`: create/update/delete). → implementado con `evaluateDrift` + `parseResourceChanges`; un plan `-refresh-only` llena solo `resource_drift`, por eso se leen las dos listas (sin duplicar addresses).
- [x] 2.2 Implement drift report generation (resources added/modified/deleted outside Terraform) with structured output. → `buildDriftReport` (`added/modified/deleted`, total, modo, override).
- [x] 2.3 Create `scripts/ci/infrastructure-drift-detection.test.mjs` with unit tests (mock exit codes 0/1/2, mock plan JSON, mock override). → 10 tests (incluye `resource_drift` de un plan `-refresh-only` y dedupe por address).
- [x] 2.4 Ensure script outputs structured JSON report + exit code (0 = no drift, 1 = error, 2 = drift). Exit 2 = fail by default (configurable to alert via `DRIFT_MODE=alert`). → CLI: exit 0 verde, 1 rojo; override pasa con warning auditado.

### 3. Workflow (scheduled)

- [x] 3.1 Create `.github/workflows/infrastructure-drift.yml` (scheduled, nightly) with `terraform plan -refresh-only -detailed-exitcode`. → cron `0 4 * * *` + dispatch.
- [x] 3.2 Add artifact upload (90d, SARIF or JSON) + optional Code Scanning upload. → artifact JSON 90 días (SARIF no aplica a este reporte).
- [ ] 3.3 Verify scheduled workflow runs on `main` branch. → **BLOQUEADO (externo)**: requiere `AWS_ROLE_ARN` y state remoto; el workflow está deshabilitado sin él.
- [x] 3.4 Configure read-only OIDC credentials for the nightly workflow (least privilege: `terraform plan -refresh-only` needs read-only AWS creds). → `vars.DRIFT_ROLE_ARN` (fallback `AWS_ROLE_ARN`); el rol read-only se documenta en `stage-6-drift-detection.md`.
- [x] 3.5 Document public-repo keepalive (scheduled workflows deactivate after 60 days without activity) — recommend private repo or keepalive workflow. → sección "Keepalive" del doc.

### 4. Wiring in deploy.yml (pre-apply)

- [ ] 4.1 Add job `drift-check` in `deploy.yml` (pre-apply) that runs drift detection and fails if drift is found (per decision: block by default). → **NO aplica por decisión**: el doc autoritativo pide drift nocturno separado, no por deploy; documentado en `stage-6-drift-detection.md`.
- [ ] 4.2 Append `drift-check` to the existing `stage6-security-complete` aggregator's `needs` (S1 owns creation; S2 only appends): `needs: [iac-plan-scan-verify, drift-check]`. → **N/A** por 4.1: no hay job `drift-check` en `deploy.yml`; el agregador sigue con S1.
- [x] 4.3 Verify `stage6-security-complete` is cabled to `deploy-staging` (owned by S1 task 2.5; S2 only verifies). → verificado (`needs: [ecr-push, transfer-gate, stage6-security-complete]`).
- [x] 4.4 (reworded) Negative test: drift detected (exit 2) → nightly workflow fails (exit 1). Aggregator wiring descoped (nightly-only). → unit test `evaluateDrift({exitCode: 2})` false; el workflow sale 1.

### 5. Override mechanism

- [x] 5.1 Define override: `workflow_dispatch` input `override_drift=true` gated by maintainer permission, with audit log. → input choice + step "Audit override" en el summary. El gate real es el permiso de escritura que GitHub exige para lanzar el dispatch (no hay chequeo extra de role); la spec y el doc lo dicen así.
- [x] 5.2 Add spec scenario: override with audit log → gate passes; no override → gate blocks. → `specs/infrastructure-drift/spec.md`.
- [x] 5.3 Document override procedure in `docs/ci-cd/stage-6-drift-detection.md`. → sección "Override".

### 6. Delta spec

- [x] 6.1 Update `specs/infrastructure-drift/spec.md` with: exit code 2 = block (default) or alert (configurable); override mechanism scenario; stale-state triage. → cubierto (triage en el doc; el spec ya define exit codes y override).

### 7. Stale-state triage

- [x] 7.1 Document known stale-state drift patterns (state out of date, manual console changes). → sección "Triage de state obsoleto".
- [x] 7.2 Provide baseline mechanism for known drift (documented exceptions). → excepción documentada (import/codificar recurso); el override queda auditado.

### 8. Documentación

- [x] 8.1 Create `docs/ci-cd/stage-6-drift-detection.md`. → creado.
- [x] 8.2 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with drift detection section. → §9c.

### 9. Verificación

- [x] 9.1 Run `openspec validate cd-stage6-drift-detection --strict` and confirm no errors. → válido.
- [x] 9.2 Run unit tests for `infrastructure-drift-detection.mjs` and confirm green. → 10 tests; actionlint 0; zizmor 0.
- [ ] 9.3 Verify scheduled workflow runs and captures drift (if any). → **BLOQUEADO (externo)**: sin AWS/state remoto.
