# Change: cd-stage6-secrets-config

## Tasks

### 1. Platform decision record

- [x] 1.1 Record ECS-vs-K8s decision (recommend: stay on ECS; cite D9 + "0 clusters provisioned"). — `proposal.md` §Decision record + `docs/ci-cd/secrets-management.md` §1: ECS Fargate.
- [ ] 1.2 If K8s: record ESO-vs-Vault-CE ADR (ESO recommended: OSS vs BSL, free vs paid). — N/A: rama K8s no elegida; comparación ESO (Apache-2.0) vs Vault CE (BSL) queda documentada en §1 como condicional.
- [x] 1.3 Document decision rationale in proposal.md. — Tabla de decisiones + sección `skip_specs`.

### 2. Secrets solution (ECS path — default)

- [x] 2.1 Select target doc (stage-6-adjusted? §34 of empresarial? new `docs/ci-cd/secrets-management.md`). — Nuevo `docs/ci-cd/secrets-management.md`; puntero desde el runbook de staging §7 y §10.
- [x] 2.2 Document ARN-injection pattern (GitHub env holds ARN, value never leaves SM, injected at task start). — Doc §2 con diagrama e invariantes; template de C6 usa `secrets[].valueFrom`.
- [x] 2.3 Document least-privilege IAM (task execution role `secretsmanager:GetSecretValue` scoped to specific ARNs, no wildcard). — Doc §3 + `infrastructure/modules/ecs` (policies por ARNs) e `iam-oidc` (`PassRole` condicionado).
- [x] 2.4 Document rotation policy (90 days / SM rotation Lambda). — Doc §4; RDS master vía `manage_master_user_password`; rotación Lambda como follow-up declarado.
- [x] 2.5 Document CloudTrail audit (SM access logging). — Doc §5 (eventos de gestión, alertas recomendadas en Stage 10).
- [x] 2.6 Document env-scoped secret separation (staging vs prod). — Doc §6 (ARNs y prefijos `STAGING_*`/`PROD_*`, nunca compartidos).
- [x] 2.7 Cross-reference C1 runbook §2.3 and C4 SDK-key pattern (unblock C4.1). — Runbook §2/§7 enlazado; `cd-stage6-feature-flags-init/tasks.md` 4.1 apunta a `secrets-management.md` §8.

### 3. Config path (ECS)

- [x] 3.1 Document non-secret config injection (GitHub repo vars `AWS_ROLE_ARN`, environment `STAGING_URL`, task-def `environment:` block). — Doc §7 (tabla de dónde vive cada dato) + template de staging.

### 4. K8s path (conditional, only if decision = K8s)

- [ ] 4.1 ESO install via C5 cluster (IRSA/OIDC role for ESO pod). — N/A: plataforma ECS.
- [ ] 4.2 SecretStore/ClusterSecretStore → AWS SM backend. — N/A.
- [ ] 4.3 ExternalSecret per `DATABASE_URL`/`JWT`/`AES_GCM_KEY`. — N/A.
- [ ] 4.4 IRSA scoped `GetSecretValue` (no wildcard). — N/A.
- [ ] 4.5 SOPS+age if C6 option B (GitOps). — N/A (C6 eligió push/ECS).

### 5. Specs

- [x] 5.1 ECS: `skip_specs: true` + rationale (no behavioral spec change). — `.openspec.yaml` + `proposal.md` §skip_specs.
- [ ] 5.2 K8s: delta `specs/secrets-management/spec.md`. — N/A: rama K8s no elegida.

### 6. Documentation + verification

- [x] 6.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` secrets section. — Nueva “### Secretos y configuración” en §7 + referencia en §10.
- [x] 6.2 Create/update RTM `docs/traceability/cd-stage6-secrets-config.md`. — RTM con 8 requisitos, tareas, código, pruebas y evidencia.
- [x] 6.3 Run `openspec validate cd-stage6-secrets-config --strict` and confirm no errors. — `Change 'cd-stage6-secrets-config' is valid` (skip_specs informado).
- [x] 6.4 Grep-assert no secret values in git (only ARNs). — Guard `scripts/ci/secrets-config-guard.mjs` (14 tests) + step `Guard secrets config (ARN-only)` en el job `secrets` de `ci.yml`; `scanRepository()` sobre `deploy/` e `infrastructure/` devuelve 0 hallazgos.
