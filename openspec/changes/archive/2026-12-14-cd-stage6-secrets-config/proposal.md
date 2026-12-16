# Change: cd-stage6-secrets-config

## Why

Stage 6 includes "Config + Secrets injection (Vault/External Secrets Operator)". Today secrets are injected via AWS Secrets Manager ARNs in the task definition (DATABASE_URL, SECRETKEY, REFRESHSECRETKEY, AES_GCM_KEY…), which already covers the ECS case. Vault/ESO only applies if the platform migrates to Kubernetes.

## What Changes

- **Platform decision record**: ECS vs K8s. Recommendation: stay on ECS (0 clusters provisioned, D9). If K8s chosen, Vault/ESO becomes relevant.
- **ECS path (default, no code)**: document AWS Secrets Manager as the valid solution — ARN-injection pattern (GitHub env holds ARN, value never leaves SM, injected at task start), least-privilege IAM (task execution role `secretsmanager:GetSecretValue` scoped to specific ARNs, no wildcard), rotation policy (90 days / SM rotation Lambda), CloudTrail audit, env-scoped secret separation (staging vs prod).
- **K8s path (conditional)**: ESO (OSS, recommended) vs Vault CE (self-hosted, BSL). ESO install via C5 cluster, SecretStore/ClusterSecretStore → AWS SM backend, ExternalSecret per `DATABASE_URL`/`JWT`/`AES_GCM_KEY`, IRSA scoped `GetSecretValue`, SOPS+age if C6 option B.
- **Config path**: document non-secret config injection (GitHub repo vars `AWS_ROLE_ARN`, environment `STAGING_URL`, task-def `environment:` block).
- **Secrets boundary**: secrets injection → this change; render never inlines secret values (→ C6).
- **Dependencies**: C5 (if K8s), C1 (ECS pattern source), C6 option B (SOPS coupling), C4 (SDK key injection pattern — C7 unblocks C4.1).

## Non-Goals (scope boundary)

- Secret scanning changes → already covered by `pre-commit-secret-gate` / `ci-secret-scanning`.
- App code changes → none (ECS path is documentation only).
- Rotation automation → future change (SM rotation Lambda).
- Vault HA / enterprise features → out of scope.

## Impact

- Affected specs: none (`skip_specs: true` — ECS-first path). The K8s path (ESO/Vault) would require flipping `skip_specs` to false and adding a `secrets-management` delta spec.
- Affected code: `deploy/` or `k8s/` (only if K8s)
- Esfuerzo: **S** (ECS) / **M** (K8s)
- Bloqueante para: C4 (uses as reference, not blocking)

## Dependencies

- Platform decision (ECS vs K8s) — recorded in this change.
- C5 (`cd-stage6-iac-terraform`) — if K8s (cluster + IRSA).
- C1 (`cd-stage6-pipeline-activation`) — ECS pattern source (STAGING\_\* ARNs).
- C6 (`cd-stage6-manifest-render`) — option B (SOPS+age coupling).

## Risks

- Vault CE BSL licensing (not true OSS).
- ESO CRD upgrade cadence.
- Secret sprawl if SM ARNs drift.
- GitOps key-management failure (age key loss = unrecoverable manifests).

## Decisions (2026-12-11)

**Plataforma: ECS Fargate (ya provisionada por C5). No se instala Vault ni
ESO. La rama K8s queda documentada como condicional.**

| Decisión                              | Elegido                                               | Alternativa y por qué no                                                                  |
| ------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ECS vs K8s                            | ECS                                                   | 0 clusters K8s; C5 aprovisiona ECS. Vault/ESO no aplican.                                 |
| Mecanismo                             | Secrets Manager + ARN injection                       | Valores fuera del repo/workflow/artifact; el execution role lee solo sus ARNs.            |
| Manage de secretos K8s (si algún día) | ESO (Apache-2.0)                                      | Vault CE es BSL (no OSS puro) y exige operar el cluster de Vault.                         |
| Config no secreta                     | GitHub vars/environment + `environment:` del template | Mezclarla con secretos obliga a rotar lo que no es credencial y difumina el blast radius. |

Artefactos: `docs/ci-cd/secrets-management.md` (patrón, IAM, rotación,
auditoría, entornos), guard `scripts/ci/secrets-config-guard.mjs` en el job
`secrets` de CI, y cross-refs en el runbook de staging y en C4 (SDK key).

## skip_specs

`skip_specs: true` porque la rama elegida (ECS) **no cambia comportamiento de
la app**: formaliza un patrón ya implementado en C1/C5/C6 y lo verifica con un
guard. La capability `secrets-management` solo tendría delta si se eligiera K8s
(ESO/Vault), que queda fuera de alcance. Requisitos operativos y verificación:
`docs/ci-cd/secrets-management.md` §2–§9.

## Blocking from day 1

- Secret scanning (Gitleaks) must pass in CI.
- No plaintext secrets in repository or workflow files.
- Negative test: committed secret → pipeline fails (fail-closed).
