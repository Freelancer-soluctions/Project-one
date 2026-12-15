# Change: cd-stage6-security-iac-plan-scan

## Tasks

### 1. Aggregator mode

- [x] 1.1 Create mode `stage6-security` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`) + extend `stage-aggregator-verdict.test.mjs`. → `DISABLED_JOBS`/`MODE_LABELS` + 3 tests nuevos (76 en total).
- [x] 1.2 Run `openspec validate cd-stage6-security-iac-plan-scan --strict` and confirm no errors. → válido.

### 2. Cableado al agregador (single ownership: S1)

- [x] 2.1 Extract verification logic into testable module `scripts/ci/iac-plan-scan-verify.mjs` (+ `iac-plan-scan-verify.test.mjs`) following repo pattern (logic in module, workflow invokes CLI with JSON). → 7 tests.
- [x] 2.2 Implement verification mechanism: GitHub Checks API lookup by commit SHA. Handle "no PR scan exists" as fail-closed with clear message. Avoid `workflow_run` unless commit-SHA matching is proven. → `evaluateIacPlanScan` exige ambos checks `completed/success`; falta = fallo. Además recibe `--changed-files`: si el commit no tocó `infrastructure/**`, `terraform.yml` o `.config/.checkov.yml`, el gate no exige checks (skip explícito `no-iac-change`); sin lista es fail-closed. `terraform.yml` ejecuta el plan también en `push`, porque el deploy no ocurre en PR. Carrera de arranque cubierta: un check ausente o `queued`/`in_progress` sale 2 (pendiente) y el job reintenta hasta 10 min antes de fallar; un check fallido sale 1 y corta.
- [x] 2.3 Add job `iac-plan-scan-verify` in `deploy.yml` (thin CLI invocation of `iac-plan-scan-verify.mjs`). → `gh api .../check-runs` + CLI.
- [x] 2.4 Create aggregator `stage6-security-complete` in `deploy.yml` (`if: always()`, `needs: [iac-plan-scan-verify]`, mode `stage6-security`). → creado.
- [x] 2.5 Cable `stage6-security-complete` into `deploy-staging` `needs` (no `always()` on deploy-staging; el agregador es el gate). → `needs: [ecr-push, transfer-gate, stage6-security-complete]`. `stage6-testing-complete` NO puede ir aquí porque él mismo depende de `deploy-staging` (circular); se cablea por separado donde corresponde.
- [ ] 2.6 Negative test: scan failure blocks deploy (unit test in `iac-plan-scan-verify.test.mjs` + end-to-end in `deploy.yml`). → unit: falta/fallo/in_progress; el E2E queda bloqueado sin AWS (ver 5.3).

### 3. Prerequisites & ruleset binding

- [x] 3.1 Document prerequisite ordering: `TF_PLAN_ENABLED=true` (repo var) + AWS provisioning hitos (5.x/6.x) must be completed before enabling this gate. → comentario en el job + §9c de `stage-6-deploy-staging-adjusted.md`.
- [ ] 3.2 Document ruleset binding: `stage6-security-complete` bound to ruleset 21227644 as required check (manual owner action, out-of-repo) — consistent with `stage6-testing-complete`. → **BLOQUEADO (acción manual del owner)**.
- [x] 3.3 Document ownership contract: S1 owns creation of mode `stage6-security` and initial `stage6-security-complete` aggregator. S2–S5 only append their jobs to the aggregator's `needs`. → documentado en el comentario de `stage-aggregator-verdict.mjs`, en §9c de `stage-6-deploy-staging-adjusted.md` y en los artifacts del change.

### 4. Documentación

- [x] 4.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with the security section (IaC plan-time scan relationship with C5). → §9c.
- [x] 4.2 Verify consistency with `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 6 SECURITY box. → el box lista el plan-scan; el gate lo hace bloqueante (sin cambios al doc autoritativo).

### 5. Verificación

- [x] 5.1 Run `openspec validate cd-stage6-security-iac-plan-scan --strict` and confirm no errors. → válido.
- [x] 5.2 Run unit tests for `iac-plan-scan-verify.mjs` and confirm green. → 13 tests; actionlint 0; zizmor 0.
- [ ] 5.3 Run `deploy.yml` end-to-end (staging) and confirm IaC plan scan gate passes. → **BLOQUEADO (externo)**: workflow `disabled_manually`, sin AWS ni `TF_PLAN_ENABLED=true`.
