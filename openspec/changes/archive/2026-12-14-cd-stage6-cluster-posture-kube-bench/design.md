# Design: cd-stage6-cluster-posture-kube-bench

## ADR-1: No-op closure (K8s not provisioned)

**Decision:** Close as no-op. No kube-bench job is added; the design is recorded for when K8s is provisioned.

**Rationale:** The repo deploys to ECS Fargate (0 clusters provisioned). kube-bench applies only to Kubernetes clusters.

## ADR-2: Nocturnal schedule (not per-deploy)

**Decision:** If K8s is provisioned, kube-bench runs nocturnally (not per-deploy), because per-deploy runs would miss changes made outside IaC.

**Rationale:** Per-deploy kube-bench would not detect drift from manual changes. Nocturnal schedule catches all changes.

## ADR-3: Managed services excluded

**Decision:** Acknowledge that managed services (control plane) are outside kube-bench scope. Register as a known gap.

**Rationale:** kube-bench only covers worker nodes. Control plane (etcd, API server) is managed by the cloud provider and not scannable.

## Threat Model

| Threat                   | Mitigation                                                          |
| ------------------------ | ------------------------------------------------------------------- |
| Cluster misconfiguration | kube-bench (CIS benchmark) nocturnal scan                           |
| Stale AKS profile        | Use latest compatible profile (aks-1.7/aks-1.8, not legacy aks-1.0) |

## Rollback Plan

- No-op: no changes to revert. Design doc remains as reference.
