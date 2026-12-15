# Design: cd-stage6-secrets-config

## ADR-1: Platform decision (ECS vs K8s)

**Decision:** Stay on ECS Fargate (per D9, 0 clusters provisioned). If K8s chosen later, Vault/ESO becomes relevant.

**Rationale:** The repo deploys to ECS Fargate. AWS Secrets Manager ARN injection already covers ECS. Vault/ESO only applies if migrating to Kubernetes.

## ADR-2: ECS path = AWS Secrets Manager (no runtime code change)

**Decision:** Document AWS Secrets Manager as the valid solution. No app or runtime code changes. The only code is the CI config guard `scripts/ci/secrets-config-guard.mjs` plus its step in the `secrets` job.

**Rationale:** Secrets are already injected via `STAGING_*_SECRET_ARN` in the task definition. The "gap" is documentation plus a check that keeps `environment:` free of secret values.

## ADR-3: K8s path = ESO over Vault CE

**Decision:** If K8s chosen, use External Secrets Operator (OSS, free) over Vault CE (self-hosted, BSL).

**Rationale:** ESO is OSS with no license cost. Vault CE is BSL (not true OSS) and has limited free tier. ESO syncs from AWS SM/Vault → K8s Secrets.

## ADR-4: Config path (non-secret)

**Decision:** Non-secret config via GitHub repo vars (`AWS_ROLE_ARN`), environment `STAGING_URL`, and task-def `environment:` block.

**Rationale:** Secrets and config are separate concerns. Config is non-sensitive and can be in git/env vars.

## Threat Model

| Threat              | Mitigation                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| Secret in git       | Gitleaks on the PR diff + `secrets-config-guard` on `deploy/` and `infrastructure/` (inline values fail) |
| Secret in manifest  | Render accepts only ARNs (`secrets[].valueFrom`); `environment:` holds config only                       |
| Secret sprawl       | Env-scoped secrets (staging ≠ prod, `STAGING_*` / `PROD_*` prefixes)                                     |
| Secret leak in logs | `::add-mask::` in GitHub Actions; structured logs exclude env vars                                       |

Deferred (K8s / GitOps only): SOPS+age for manifests (C6 option B). It does
not apply to the chosen ECS push path.

## Rollback Plan

- ECS: remove the `Guard secrets config (ARN-only)` step from the `secrets` job. Runtime is untouched (documentation plus CI check).
- K8s: revert ExternalSecret changes; secrets remain in AWS SM.
