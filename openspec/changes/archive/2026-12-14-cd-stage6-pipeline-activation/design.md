# Design: cd-stage6-pipeline-activation

## ADR-1: Concurrency with queue: max

**Decision:** Use `queue: max` (not `cancel-in-progress`) to avoid losing intermediate deploys. `cancel-in-progress: true` is incompatible with `queue: max`.

**Rationale:** Canceling in-progress deploys can lose intermediate versions. Queueing serializes deploys without cancellation.

## ADR-2: OIDC federation (no long-lived credentials)

**Decision:** Use OIDC federation for AWS authentication. No long-lived AWS keys in GitHub secrets. Role scoped to repo+branch+environment.

**Rationale:** Eliminates the class of leaked long-lived cloud secrets. Tokens are job-scoped and expire in minutes.

## ADR-3: Environment configuration

**Decision:** GitHub Environments `staging`/`production` with required reviewers, wait timer, and branch restrictions (where available — private+Free has limitations).

**Rationale:** Environment protection provides approval gates. In private+Free, use `workflow_dispatch` + manual review as workaround.

## ADR-4: Activation prerequisites

**Decision:** Workflow enabled only after AWS provisioning hitos (5.x/6.x) completed. `AWS_ROLE_ARN` must be populated as a **repository-level** variable (not environment-scoped; `ecr-push` gates on it without an `environment:` block).

**Rationale:** Enabling before prerequisites would fail on every run. Document as explicit prerequisite.

## Threat Model

| Threat                      | Mitigation                           |
| --------------------------- | ------------------------------------ |
| OIDC role misconfiguration  | Workflow fails fast with clear error |
| Concurrency group collision | Per-environment group naming         |
| Environment secrets missing | Phase 2 blocked until populated      |

## Rollback Plan

- Disable the workflow (set `TF_PLAN_ENABLED=false` or remove trigger). No data loss.
