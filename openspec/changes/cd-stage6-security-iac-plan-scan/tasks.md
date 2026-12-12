# Change: cd-stage6-security-iac-plan-scan

## Tasks

### 1. Aggregator mode

- [ ] 1.1 Create mode `stage6-security` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`) + extend `stage-aggregator-verdict.test.mjs`.
- [ ] 1.2 Run `openspec validate cd-stage6-security-iac-plan-scan --strict` and confirm no errors.

### 2. Cableado al agregador (single ownership: S1)

- [ ] 2.1 Extract verification logic into testable module `scripts/ci/iac-plan-scan-verify.mjs` (+ `iac-plan-scan-verify.test.mjs`) following repo pattern (logic in module, workflow invokes CLI with JSON).
- [ ] 2.2 Implement verification mechanism: GitHub Checks API lookup by commit SHA. Handle "no PR scan exists" as fail-closed with clear message. Avoid `workflow_run` unless commit-SHA matching is proven.
- [ ] 2.3 Add job `iac-plan-scan-verify` in `deploy.yml` (thin CLI invocation of `iac-plan-scan-verify.mjs`).
- [ ] 2.4 Create aggregator `stage6-security-complete` in `deploy.yml` (`if: always()`, `needs: [iac-plan-scan-verify]`, mode `stage6-security`).
- [ ] 2.5 Cable `stage6-security-complete` into `deploy-staging` `needs` (alongside `stage6-testing-complete`).
- [ ] 2.6 Negative test: scan failure blocks deploy (unit test in `iac-plan-scan-verify.test.mjs` + end-to-end in `deploy.yml`).

### 3. Prerequisites & ruleset binding

- [ ] 3.1 Document prerequisite ordering: `TF_PLAN_ENABLED=true` (repo var) + AWS provisioning hitos (5.x/6.x) must be completed before enabling this gate.
- [ ] 3.2 Document ruleset binding: `stage6-security-complete` bound to ruleset 21227644 as required check (manual owner action, out-of-repo) — consistent with `stage6-testing-complete`.
- [ ] 3.3 Document ownership contract: S1 owns creation of mode `stage6-security` and initial `stage6-security-complete` aggregator. S2–S5 only append their jobs to the aggregator's `needs`.

### 4. Documentación

- [ ] 4.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with the security section (IaC plan-time scan relationship with C5).
- [ ] 4.2 Verify consistency with `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 6 SECURITY box.

### 5. Verificación

- [ ] 5.1 Run `openspec validate cd-stage6-security-iac-plan-scan --strict` and confirm no errors.
- [ ] 5.2 Run unit tests for `iac-plan-scan-verify.mjs` and confirm green.
- [ ] 5.3 Run `deploy.yml` end-to-end (staging) and confirm IaC plan scan gate passes.
