# Design: cd-stage6-secrets-config

## ADR-1: Platform decision (ECS vs K8s)

**Decision:** Stay on ECS Fargate (per D9, 0 clusters provisioned). If K8s chosen later, Vault/ESO becomes relevant.

**Rationale:** The repo deploys to ECS Fargate. AWS Secrets Manager ARN injection already covers ECS. Vault/ESO only applies if migrating to Kubernetes.

## ADR-2: ECS path = AWS Secrets Manager (no code change)

**Decision:** Document AWS Secrets Manager as the valid solution. No code change needed.

**Rationale:** Secrets are already injected via `STAGING_*_SECRET_ARN` in the task definition. The "gap" is documentation, not implementation.

## ADR-3: K8s path = ESO over Vault CE

**Decision:** If K8s chosen, use External Secrets Operator (OSS, free) over Vault CE (self-hosted, BSL).

**Rationale:** ESO is OSS with no license cost. Vault CE is BSL (not true OSS) and has limited free tier. ESO syncs from AWS SM/Vault → K8s Secrets.

## ADR-4: Config path (non-secret)

**Decision:** Non-secret config via GitHub repo vars (`AWS_ROLE_ARN`), environment `STAGING_URL`, and task-def `environment:` block.

**Rationale:** Secrets and config are separate concerns. Config is non-sensitive and can be in git/env vars.

## Threat Model

| Threat              | Mitigation                                                         |
| ------------------- | ------------------------------------------------------------------ |
| Secret in git       | Never commit secrets; use SOPS+age for GitOps (option B)           |
| Secret sprawl       | Env-scoped secrets (staging ≠ prod)                                |
| Secret leak in logs | `::add-mask::` in GitHub Actions; structured logs exclude env vars |

## Rollback Plan

- ECS: no rollback needed (documentation change only).
- K8s: revert ExternalSecret changes; secrets remain in AWS SM.
