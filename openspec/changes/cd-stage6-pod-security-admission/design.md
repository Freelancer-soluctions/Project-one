# Design: cd-stage6-pod-security-admission

## ADR-1: No-op closure (K8s not provisioned)

**Decision:** Close as no-op. No Pod Security Admission labels are applied; the design is recorded for when K8s is provisioned.

**Rationale:** The repo deploys to ECS Fargate (0 clusters provisioned). Pod Security Admission applies only to Kubernetes.

## ADR-2: Native K8s feature (no external controller)

**Decision:** If K8s is provisioned, use native Pod Security Admission (GA since 1.25) with namespace labels. No external controller needed.

**Rationale:** PSA is built into kube-apiserver. No additional deployment or licensing. Levels: privileged/baseline/restricted; modes: enforce/audit/warn.

## ADR-3: Not in aggregator

**Decision:** PSA is not wired to `stage6-security-complete` aggregator (intentional, documented).

**Rationale:** PSA is a cluster-level config, not a per-deploy check. It does not produce a pass/fail per deployment.

## Threat Model

| Threat                       | Mitigation                           |
| ---------------------------- | ------------------------------------ |
| Namespace without PSA labels | De facto privileged; document as gap |
| Controller not active        | Verify with privileged pod test      |

## Rollback Plan

- No-op: no changes to revert. Design doc remains as reference.
