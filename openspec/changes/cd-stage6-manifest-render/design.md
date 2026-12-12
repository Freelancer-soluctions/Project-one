# Design: cd-stage6-manifest-render

## ADR-1: ECS bridge (recommended default)

**Decision:** If staying on ECS Fargate, use a versioned task-def template + envsubst/jq render + apply via `register-task-definition` (existing pattern). No Helm/ArgoCD.

**Rationale:** A/B decision (push vs GitOps) only applies if migrating to Kubernetes. The repo deploys to ECS Fargate. The ECS bridge delivers "manifest render + apply with rollback" on the current platform without inventing new infra. Rollback via existing `deploymentCircuitBreaker={enable:true,rollback:true}`.

## ADR-2: Helm 4 (option A, if K8s)

**Decision:** Use `helm upgrade --install --wait --rollback-on-failure` (Helm 4). Never `--atomic` (removed in `helm install` in Helm 4, deprecated alias in upgrade).

**Rationale:** Rev 20 box: "--atomic en Helm 3; renombrado --rollback-on-failure en Helm 4". `--wait` takes values (watcher/legacy).

## ADR-3: GitOps (option B, if K8s)

**Decision:** CI updates digest in separate config repo; ArgoCD reconciles. Gate `gh attestation verify` BEFORE config-repo commit. Policy Controller (Kyverno/OPA) as in-cluster backup.

**Rationale:** Rev 20 box: "ArgoCD recomienda un repo de config separado". Direct push vs PR decided at implementation (token scope, branch protection).

## ADR-4: Secrets boundary

**Decision:** Secrets injection → `cd-stage6-secrets-config`. Render never inlines secret values (use placeholders/envsubst with Secrets Manager ARNs).

**Rationale:** Avoids overlap with C7. Render produces a template; secrets are injected at deploy time by the orchestrator.

## ADR-5: Rollback per branch

| Branch       | Rollback mechanism                                                             |
| ------------ | ------------------------------------------------------------------------------ |
| ECS (bridge) | `deploymentCircuitBreaker={enable:true,rollback:true}` (already in deploy.yml) |
| K8s-A (push) | Helm `--rollback-on-failure` (automatic on failure)                            |
| K8s-B (pull) | `git revert` / ArgoCD sync-failure policy                                      |

## Threat Model

| Threat                              | Mitigation                                      |
| ----------------------------------- | ----------------------------------------------- |
| Unverified manifest applied         | Attestation gate before apply (fail-closed)     |
| Rollback failure                    | Per-branch rollback mechanism tested in staging |
| Secret leakage in rendered manifest | Secrets never inlined; placeholders only        |

## Rollback Plan

- ECS: circuit breaker auto-rollback (already configured).
- K8s-A: Helm auto-rollback on failure.
- K8s-B: `git revert` on config repo → ArgoCD syncs back.
