# Design: cd-stage6-drift-detection

## ADR-1: Nightly-only (not per-deploy)

**Decision:** Drift detection runs nocturnally via scheduled workflow, not per-deploy. Per-deploy drift check is out of scope unless explicitly justified.

**Rationale:** Per-deploy runs would miss changes made outside IaC. Nocturnal schedule catches all drift. Per-deploy would also add latency to every deploy.

## ADR-2: Exit code handling

**Decision:** Exit code 0 = no drift (success), 1 = error (fail), 2 = drift detected (block by default; configurable to alert via `DRIFT_MODE=alert`).

**Rationale:** "Blocking from day 1" philosophy: drift is a security concern and should block by default. Alert mode available for gradual adoption.

## ADR-3: Override mechanism

**Decision:** `workflow_dispatch` input `override_drift=true`, gated by the repository write access GitHub already requires to dispatch a workflow, with an audit entry (actor, commit, run) in the run summary.

**Rationale:** Emergency override must be auditable. Dispatch is already limited to writers, so no extra permission check is needed (the REST endpoint to read a user's permission needs admin, which `GITHUB_TOKEN` does not have).

## ADR-4: Evidence artifact

**Decision:** Artifact of evidence (90d, SARIF or JSON) + upload to Code Scanning (optional).

**Rationale:** Drift evidence must be retained for audit. 90 days matches the standard retention policy.

## Threat Model

| Threat                             | Mitigation                                     |
| ---------------------------------- | ---------------------------------------------- |
| State out of date (false positive) | Complete import in C5; document triage process |
| Cost of nightly execution          | `if: github.event_name == 'schedule'`          |
| Public repo deactivation (60 days) | Keepalive or private repo                      |
| Unauthorized override              | Dispatch requires write access + audit log     |

## Rollback Plan

- Remove the scheduled workflow; no data loss (detection only, no state mutation).
