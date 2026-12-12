# Change: cd-stage6-drift-detection

## Tasks

### 1. Aggregator mode (owned by S1 — S2 only appends)

- [ ] 1.1 Verify mode `stage6-security` exists in `scripts/ci/stage-aggregator-verdict.mjs` (created by S1). If not, create it (fallback).
- [ ] 1.2 Run `openspec validate cd-stage6-drift-detection --strict` and confirm no errors.

### 2. Drift detection script

- [ ] 2.1 Create `scripts/ci/infrastructure-drift-detection.mjs` (testable module) with exit code parsing (0 = no drift, 1 = error, 2 = drift) and plan JSON parsing (`terraform plan -refresh-only -json` → `resource_changes[]` with `change.actions`: create/update/delete).
- [ ] 2.2 Implement drift report generation (resources added/modified/deleted outside Terraform) with structured output.
- [ ] 2.3 Create `scripts/ci/infrastructure-drift-detection.test.mjs` with unit tests (mock exit codes 0/1/2, mock plan JSON, mock override).
- [ ] 2.4 Ensure script outputs structured JSON report + exit code (0 = no drift, 1 = error, 2 = drift). Exit 2 = fail by default (configurable to alert via `DRIFT_MODE=alert`).

### 3. Workflow (scheduled)

- [ ] 3.1 Create `.github/workflows/infrastructure-drift.yml` (scheduled, nightly) with `terraform plan -refresh-only -detailed-exitcode`.
- [ ] 3.2 Add artifact upload (90d, SARIF or JSON) + optional Code Scanning upload.
- [ ] 3.3 Verify scheduled workflow runs on `main` branch.
- [ ] 3.4 Configure read-only OIDC credentials for the nightly workflow (least privilege: `terraform plan -refresh-only` needs read-only AWS creds).
- [ ] 3.5 Document public-repo keepalive (scheduled workflows deactivate after 60 days without activity) — recommend private repo or keepalive workflow.

### 4. Wiring in deploy.yml (pre-apply)

- [ ] 4.1 Add job `drift-check` in `deploy.yml` (pre-apply) that runs drift detection and fails if drift is found (per decision: block by default).
- [ ] 4.2 Append `drift-check` to the existing `stage6-security-complete` aggregator's `needs` (S1 owns creation; S2 only appends): `needs: [iac-plan-scan-verify, drift-check]`.
- [ ] 4.3 Verify `stage6-security-complete` is cabled to `deploy-staging` (owned by S1 task 2.5; S2 only verifies).
- [ ] 4.4 Negative test: drift detected (exit 2) → aggregator fails.

### 5. Override mechanism

- [ ] 5.1 Define override: `workflow_dispatch` input `override_drift=true` gated by maintainer permission, with audit log.
- [ ] 5.2 Add spec scenario: override with audit log → gate passes; no override → gate blocks.
- [ ] 5.3 Document override procedure in `docs/ci-cd/stage-6-drift-detection.md`.

### 6. Delta spec

- [ ] 6.1 Update `specs/infrastructure-drift/spec.md` with: exit code 2 = block (default) or alert (configurable); override mechanism scenario; stale-state triage.

### 7. Stale-state triage

- [ ] 7.1 Document known stale-state drift patterns (state out of date, manual console changes).
- [ ] 7.2 Provide baseline mechanism for known drift (documented exceptions).

### 8. Documentación

- [ ] 8.1 Create `docs/ci-cd/stage-6-drift-detection.md`.
- [ ] 8.2 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with drift detection section.

### 9. Verificación

- [ ] 9.1 Run `openspec validate cd-stage6-drift-detection --strict` and confirm no errors.
- [ ] 9.2 Run unit tests for `infrastructure-drift-detection.mjs` and confirm green.
- [ ] 9.3 Verify scheduled workflow runs and captures drift (if any).
