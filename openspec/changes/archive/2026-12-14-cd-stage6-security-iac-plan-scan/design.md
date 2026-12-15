# Design: cd-stage6-security-iac-plan-scan

## ADR-1: Verification via GitHub Checks API lookup

**Decision:** Add job `iac-plan-scan-verify` in `deploy.yml` that verifies the Checkov scan of terraform.yml passed for the commit being deployed, via GitHub Checks API lookup by commit SHA (with documented fallback for missing scan).

**Rationale:** Status check between workflows can be fragile. Checks API lookup by SHA avoids `workflow_run` timing issues. Handle "no PR scan exists" as fail-closed with clear message.

## ADR-2: Single owner of mode + aggregator (S1)

**Decision:** S1 is the single owner of mode `stage6-security` and the initial `stage6-security-complete` aggregator (`needs: [iac-plan-scan-verify]`). S2–S5 only append their jobs to the aggregator's `needs`.

**Rationale:** Single owner prevents double-handoff. Ownership contract documented in both proposal and tasks.

## ADR-3: Prerequisite ordering

**Decision:** `TF_PLAN_ENABLED=true` (repo var) + AWS provisioning hitos (5.x/6.x) must be completed before enabling this gate. Document in runbook.

**Rationale:** The Checkov scan requires a real Terraform plan, which requires AWS provisioning. Enabling the gate before prerequisites are met would fail-closed on every deploy.

## ADR-4: Ruleset binding

**Decision:** `stage6-security-complete` bound to ruleset 21227644 as required check (manual owner action, out-of-repo) — consistent with `stage6-testing-complete`.

**Rationale:** Consistent with the testing aggregator binding pattern. Manual owner action because ruleset binding is outside the repo.

## Threat Model

| Threat                               | Mitigation                                                       |
| ------------------------------------ | ---------------------------------------------------------------- |
| Doble ownership if scan re-specified | Only cable, don't reimplement (C5 owns scan)                     |
| Status check fragility               | Checks API lookup by commit SHA; fail-closed on missing          |
| Prerequisite ordering violated       | Document in runbook; gate stays disabled until prerequisites met |
| Scan failure blocks deploy           | Fail-closed by design                                            |

## Rollback Plan

- Remove the `iac-plan-scan-verify` job from deploy.yml; aggregator reverts.
- No data loss (verification gate only).
