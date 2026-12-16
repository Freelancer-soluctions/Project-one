# Change: cd-stage6-security-iac-plan-scan

## Why

Stage 6 (Deploy Staging) requires "IaC plan-time scan (Checkov) — ANTES del apply de DEPLOY". C5 (`cd-stage6-iac-terraform`) already implements the scan (terraform.yml `static` + `plan`, blocking, fail-closed). This change formalizes it as a Stage 6 security control and cables it to the `stage6-security-complete` aggregator so it blocks the deploy if the scan fails.

## What Changes

- Add job `iac-plan-scan-verify` in `deploy.yml` that verifies the Checkov scan of terraform.yml passed for the commit being deployed (via GitHub Checks API lookup by commit SHA, with documented fallback for missing scan).
- Cable `stage6-security-complete` into `deploy-staging` `needs` (alongside `stage6-testing-complete`).
- S1 is the **single owner** of mode `stage6-security` and the initial `stage6-security-complete` aggregator (`needs: [iac-plan-scan-verify]`). S2–S5 only append their jobs to the aggregator's `needs` (documented contract).
- Extract verification logic into testable module `scripts/ci/iac-plan-scan-verify.mjs` (+ tests) following repo pattern.
- Document prerequisite ordering (`TF_PLAN_ENABLED=true` + AWS provisioning must precede enabling this gate).
- Document ruleset-binding decision (21227644, manual owner action).
- `skip_specs: true` — operational change (Checkov plan-time scan + aggregator wiring); no spec-level capability is added or modified. (Earlier "spec already exists in C5" claim retracted: no `infrastructure-as-code` capability exists.)

## Non-Goals (scope boundary)

- No reimplementar Checkov scan (→ C5 `cd-stage6-iac-terraform`).
- No cambiar `.config/.checkov.yml` (→ `iac-scanning` change).
- No agregar Infracost (→ future).
- No drift detection (→ S2 `cd-stage6-drift-detection`).
- No cluster posture (→ S3 `cd-stage6-cluster-posture-kube-bench`).

## Impact

- Affected specs: none (`skip_specs: true` — operational change; contract lives in docs/ci-cd/stage-6-deploy-staging-adjusted.md).
- Affected code: `.github/workflows/deploy.yml`, `scripts/ci/iac-plan-scan-verify.mjs`, `scripts/ci/iac-plan-scan-verify.test.mjs`
- Esfuerzo: **S** (small)
- Bloqueante para: ninguno (S1 es independiente de S2/S3/S4/S5)

## Dependencies

- C5 (`cd-stage6-iac-terraform`) — scan already implemented in terraform.yml.
- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + environments configured.

## Risks

- Doble ownership si se re-especifica el scan (mitigar: solo cablear, no reimplementar).
- Status check entre workflows puede ser frágil (mitigar con GitHub Checks API lookup por commit SHA; manejar "no PR scan exists" como fail-closed con mensaje claro).
- Prerequisite ordering: `TF_PLAN_ENABLED=true` + AWS provisioning deben preceder el gate.

## Decisions

- **Verification mechanism:** GitHub Checks API lookup by commit SHA (preferred). Handle "no PR scan exists" as fail-closed with clear message. Avoid `workflow_run` unless commit-SHA matching is proven.
- **Prerequisite ordering:** `TF_PLAN_ENABLED=true` (repo var) + AWS provisioning hitos (5.x/6.x) must be completed before enabling this gate. Document in runbook.
- **Ruleset binding:** `stage6-security-complete` bound to ruleset 21227644 as required check (manual owner action, out-of-repo) — consistent with `stage6-testing-complete`.
- **Ownership contract:** S1 owns creation of mode `stage6-security` and initial `stage6-security-complete` aggregator (`needs: [iac-plan-scan-verify]`). S2–S5 only append their jobs to the aggregator's `needs`.

## Blocking from day 1

- `iac-plan-scan-verify` fail-closed (si el scan no pasó o no se encuentra, falla), **una vez que `TF_PLAN_ENABLED=true` y los hitos AWS estén completos**. Mientras `TF_PLAN_ENABLED != true`, el gate informa y no bloquea (prerequisito C5), consistente con ADR-3.
