# Design: cd-stage6-manifest-render

## ADR-1: Render task definition from template

**Decision:** Render the ECS task definition from a template using `scripts/ci/render-task-definition.mjs`, injecting the verified digest and environment config.

**Rationale:** Separates template (versioned in git) from rendered output (ephemeral). The rendered definition is uploaded as an artifact and verified before apply.

## ADR-2: Attestation verification before apply

**Decision:** Verify build attestation (`gh attestation verify`) before applying the rendered task definition. Fail-closed.

**Rationale:** Ensures the image being deployed has valid provenance. No unattested image can reach ECS.

## ADR-3: Manifest render as a distinct job

**Decision:** `Render`, `Upload rendered task definition`, and `Verify build attestation before apply` are separate steps in `deploy-staging`.

**Rationale:** Separation allows independent failure detection and retry. Each step is auditable.

## ADR-4: Delta spec `manifest-render-apply` (no skip_specs)

**Decision:** No `skip_specs`. The delta spec `manifest-render-apply` adds three requirements: deterministic fail-closed render, attestation gate before apply, and automatic rollback (ECS circuit breaker).

**Rationale:** The deploy contract is verifiable and must live in the spec registry, so a later change cannot drop the gate or the rollback without a visible spec change. The Kubernetes (Helm and GitOps) branches are not implemented; they stay as a deferred note in the delta spec, not as requirements.

## Threat Model

| Threat                    | Mitigation                                          |
| ------------------------- | --------------------------------------------------- |
| Tampered manifest         | Attestation verification before apply (fail-closed) |
| Wrong digest in task def  | Render from verified digest (C2)                    |
| Render template injection | Template versioned in git; review required          |

## Rollback Plan

- Revert to previous task definition revision in ECS.
- No data loss (task definition is config, not state).
