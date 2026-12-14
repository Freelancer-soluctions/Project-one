# Design: cd-stage6-admission-policy

## ADR-1: No-op closure (K8s not provisioned)

**Decision:** Close as no-op. No admission policy job is added; the change documents the design for when K8s is provisioned.

**Rationale:** The repo deploys to ECS Fargate (0 clusters provisioned). A Kubernetes admission controller (Policy Controller, or Kyverno/OPA Gatekeeper) only applies if K8s is chosen. The design is recorded for future activation. The equivalent gate today is `gh attestation verify` before any ECS mutation, plus the digest re-check after the deploy.

## ADR-2: Policy Controller as sole admission definition

**Decision:** If K8s is provisioned, use Policy Controller (GitHub's chart) as the sole admission controller. No second controller (Kyverno/OPA) to avoid conflicts.

**Rationale:** One admission controller avoids conflicting policies. Policy Controller supports cosign attestation verification natively.

## Threat Model

| Threat                             | Mitigation                                                 |
| ---------------------------------- | ---------------------------------------------------------- |
| Image without attestation deployed | Policy Controller rejects (negative test required)         |
| Controller in warn mode            | Verify `enforce` mode, not `warn`/`no-match-policy: allow` |

## Rollback Plan

- No-op: no changes to revert. Design doc remains as reference for future K8s adoption.
