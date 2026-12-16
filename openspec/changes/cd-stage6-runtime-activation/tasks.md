# Change: cd-stage6-runtime-activation

## Tasks

> Tareas pendientes de runtime/externo consolidadas desde los 16 changes del Stage 6.
> Cada tarea referencia el change de origen y su número original para trazabilidad.
> Todas están bloqueadas por factores externos (AWS, Sentry, cluster K8s, reglas manuales).

### 1. AWS provisioning (bloqueante para la mayoría)

- [ ] [C1 1.2] Populate `vars.AWS_ROLE_ARN` y `vars.AWS_ACCOUNT_ID` (repo-level).
- [ ] [C1 1.3] Populate all `STAGING_*` secrets en GitHub Environment `staging` + `STAGING_URL`.
- [ ] [C1 3.3] Verificar AWS IAM trust policy scopes `sub` y `aud=sts.amazonaws.com`.
- [ ] [C1 3.4] Verificar separación de roles ECR-push vs deploy.
- [ ] [C1 5.1] Verificar ECS circuit breaker staging.
- [ ] [C1 5.2] Verificar ECS circuit breaker production.
- [ ] [C5 1.4] Verify `terraform init` contra backend remoto.
- [ ] [C5 3.1] Run `terraform plan` contra recursos creados en consola.
- [ ] [C5 3.4] Verify `terraform plan` sin drift post-import.
- [ ] [C5 5.3] Verify apply end-to-end (staging).
- [ ] [C10 1.6] Verificar seed de volumen (< 5 min para 30M filas).
- [ ] [C10 3.1] Coordinar RDS param group (`log_lock_waits=on`).
- [ ] [C10 3.2] Verificar lock-wait logs capturados.
- [ ] [C10 6.3] Run migration-volume-verify contra DB de volumen.
- [x] [C10 6.4] Negative test: migración que excede umbral falla (cubierto en unit tests).
- [ ] [C3 6.1] Run `deploy.yml` E2E y confirmar migrate log antes de `update-service`.
- [ ] [C3 6.2] Negative test: migración fallida aborta deploy sin tocar servicio.
- [ ] [C2 5.1] Run `deploy.yml` E2E y confirmar green.
- [ ] [C2 5.2] Verificar digest en task ECS corriendo == gate digest.
- [ ] [C9 6.3] Run `deploy.yml` E2E y confirmar smoke pasa.
- [x] [C9 6.4] Negative test: TLS cert expirado detectado (cubierto en unit test).
- [ ] [S1 5.3] Run `deploy.yml` E2E y confirmar IaC plan scan gate pasa.
- [x] [S1 2.6] Negative test: scan failure blocks deploy (unit tests cubren falta/fallo/in_progress).
- [ ] [S2 3.3] Verificar scheduled workflow runs en `main`.
- [x] [S2 4.1] Add job `drift-check` in `deploy.yml` (N/A por decisión: drift nocturno separado).
- [x] [S2 4.2] Append `drift-check` to aggregator needs (N/A por 4.1).
- [ ] [S2 9.3] Verificar scheduled workflow captura drift.
- [ ] [C1 8.2] Run `deploy.yml` end-to-end after a merge to `main` and confirm green.
- [ ] [C1 8.3] Verify `queue: max` behavior: push two commits quickly and confirm both deploy.
- [ ] [C1 8.4] Verify circuit breaker triggers rollback on a simulated failed deploy (optional, staging only).

### 2. GitHub environments & protection (bloqueante)

- [ ] [C1 1.1] Habilitar `deploy.yml` (remove `disabled_manually`).
- [ ] [C1 4.1] Configurar Environment `staging` (branch restriction).
- [ ] [C1 4.2] Configurar Environment `production` (reviewers, wait timer).
- [ ] [C1 4.4] Verificar branch protection ruleset incluye checks de deploy.
- [ ] [C9 4.2] Bind `stage6-testing-complete` a ruleset 21227644 (manual owner).
- [ ] [S1 3.2] Bind `stage6-security-complete` a ruleset 21227644 (manual owner).
- [ ] [C10 4.3] Ruleset binding (referencia C9 4.2).
- [ ] [C11 7.2] Ruleset binding (referencia C9 4.2).

### 3. Sentry (bloqueante por cuenta externa)

- [ ] [C7 1.2] Verify C1 runtime prerequisite (workflow enabled, AWS_ROLE_ARN).
- [ ] [C7 4.3] Add `SENTRY_AUTH_TOKEN` a GitHub Environment secrets.
- [ ] [C7 7.4] Verify `sentry-cli` dry-run (release creation).
- [ ] [C7 7.5] Verify deploy workflow E2E (staging) con/sin DSN.

### 4. Feature flags (bloqueante por proveedor)

- [ ] [C4 2.1] Create `specs/feature-flags/spec.md` (ADDED requirements).
- [ ] [C4 3.1] Add provider SDK a server/client package.json.
- [ ] [C4 4.1] Store server SDK key as GitHub Environment secret.
- [ ] [C4 4.3] Configure env-scoped config per dev/staging/prod.
- [ ] [C4 5.1] Create project in provider.
- [ ] [C4 5.2] Create initial flags (default OFF).
- [x] [C4 6.1] Add matrix workflow (ON/OFF) per §46.9.
- [ ] [C4 6.3] Verify both paths pass in CI.
- [ ] [C4 8.1] Verify flags OFF in staging (provider reachable).
- [ ] [C4 8.2] Verify flags OFF in staging (provider unreachable).
- [ ] [C4 8.3] Verify both-path CI passes.

### 5. Manifest render (ramas K8s N/A — ECS elegido)

- [ ] [C6 2.2] K8s-A: create Helm chart (N/A).
- [ ] [C6 2.3] K8s-B: create config repo layout (N/A).
- [ ] [C6 3.2] K8s-A: helm upgrade (N/A).
- [ ] [C6 4.2] K8s-A: Helm rollback (N/A).
- [ ] [C6 4.3] K8s-B: git revert/ArgoCD (N/A).
- [ ] [C6 5.2] Policy Controller K8s backup (N/A).
- [ ] [C6 5.3] Negative test attestation (parcial: requiere imagen real).
- [ ] [C6 6.3] End-to-end deploy green (bloqueada).

### 6. Secrets config (rama K8s N/A — ECS elegido)

- [ ] [C8 1.2] ESO-vs-Vault-CE ADR (N/A).
- [ ] [C8 4.1] ESO install via C5 (N/A).
- [ ] [C8 4.2] SecretStore/ClusterSecretStore (N/A).
- [ ] [C8 4.3] ExternalSecret per secrets (N/A).
- [ ] [C8 4.4] IRSA scoped (N/A).
- [ ] [C8 4.5] SOPS+age (N/A).
- [ ] [C8 5.2] K8s delta spec (N/A).

### 7. No-op closures (S3/S4/S5 — K8s no provisionado)

- [x] [S3] Perfil kube-bench, cron, SARIF, OIDC cluster, alertas, SLA (N/A — no cluster K8s, ECS runtime).
- [x] [S3] Verificación con cluster real (N/A — no existe cluster).
- [x] [S4] Labels PSA, detección namespaces, auditoría, exenciones, prueba pod privilegiado (N/A — no hay namespaces).
- [x] [S5] Policy Controller, ClusterImagePolicy, Helm values, prueba negativa, wiring (N/A — no API server K8s).

### 8. Masked data copy (decisión: sintético elegido)

- [ ] [C11 1.3] If masked accepted: proceed (N/A — sintético elegido).
- [ ] [C11 2.1] Verify postgresql_anonymizer availability (N/A).
- [ ] [C11 2.2] External masking pipeline (N/A).
- [ ] [C11 3.1] PII column inventory (bloqueado: revisión PIA).
- [ ] [C11 3.2] Map masking rules to RN-xxx (N/A con sintético).
- [ ] [C11 3.3] Security review (OWASP/PIA) sign-off (bloqueado).
- [ ] [C11 4.1-4.9] Pipeline anon, replica masking, S3, cadencia, advisory lock, rollback (N/A).
- [ ] [C11 7.1] Wire masked-data-verify into aggregator (N/A con sintético).

### 9. IaC Terraform (deferred spec)

- [ ] [C5 7.1] Create specs/infrastructure-as-code/spec.md (DEFERRED — skip_specs: true).

### 10. Governance — attestation-verify (G1)

- [x] [G1 1.1] Create mode `stage6-governance` in `scripts/ci/stage-aggregator-verdict.mjs` (strict) + extend tests.
- [x] [G1 1.2] Run `openspec validate cd-stage6-governance-attestation-verify --strict`.
- [x] [G1 2.1] Extract verification logic into `scripts/ci/attestation-verify.mjs` (+ tests).
- [x] [G1 2.2] Implement 3 executions: provenance, SPDX SBOM, CycloneDX SBOM.
- [x] [G1 2.3] Add job `attestation-verify` in `deploy.yml` (`packages: read`, `contents: read`).
- [x] [G1 2.4] Create aggregator `stage6-governance-complete` (`if: always()`, `needs: [attestation-verify]`, mode `stage6-governance`).
- [x] [G1 2.5] Cable `stage6-governance-complete` into `deploy-staging` `needs`.
- [x] [G1 2.6] Negative tests: wrong signer-workflow, self-hosted runner, missing SBOM → fail.
- [x] [G1 3.1] Document: Stage 5 attestations must be published (provenance + SBOM).
- [x] [G1 3.2] Document: `--repo` (not `--owner`), `--signer-workflow` = build.yml, `--source-ref` = refs/heads/main, `--deny-self-hosted-runners`.
- [ ] [G1 3.3] Document ruleset binding: `stage6-governance-complete` → 21227644 (manual owner).
- [x] [G1 4.1] Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with governance section.
- [x] [G1 4.2] Verify consistency with `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 6 GOVERNANCE box.
- [ ] [G1 5.1] (dedupe) Ruleset-binding follow-up (manual owner).
- [x] [G1 5.2] Run unit tests for `attestation-verify.mjs` and confirm green.
- [ ] [G1 5.3] Run `deploy.yml` E2E (staging) and confirm attestation verify gate passes.

### 10b. Governance — deployment registration (G3)

- [x] [G3-T1] Confirm `environment: staging` in deploy job; remove `deployment: false` if present.
- [x] [G3-T2] Add `deployments: write` permission to `deploy-staging` job.
- [x] [G3-T3] Add optional step to update deployment state (external URL + log URL) via `actions/github-script` (advisory by default, toggle blocking, guard `secrets.STAGING_URL != ''`, exact API calls, document external URL exposure).
- [x] [G3-T4] Negative-test task for the optional step (empty URL skip, API 403, missing permission).
- [x] [G3-T5] Document limitation: private repo + Free.
- [x] [G3-T6] Document decision not to wire G3 into `stage6-governance-complete` / ruleset (advisory control).
- [x] [G3-T7] Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with deployment registration section.
- [x] [G3-T8] Run `openspec validate cd-stage6-governance-deployment-registration --strict`.
- [ ] [G3-T9] Verify Deployment object appears after a test deploy (advisory).

### 10c. Governance — pact gates (G2)

- [ ] [G2-T1] Verify precondition (external consumer + Broker + publication) and document Go/No-Go.
- [ ] [G2-T2] If precondition unmet: document deferral and close change as dormant.
- [ ] [G2-T3] Add secrets `PACT_BROKER_BASE_URL`/`TOKEN` to environments; document in secrets-management.md.
- [ ] [G2-T4] Implement step `contract-publish-pacts`.
- [ ] [G2-T5] Implement job `contract-can-i-deploy` (pre-deploy, blocking, fail-closed, dry-run optional).
- [ ] [G2-T6] Pin `npx pact-broker` to a specific version.
- [ ] [G2-T7] Implement step `contract-record-deployment` post-smoke (staging + prod), retry + alert.
- [ ] [G2-T8] Handle rollback: re-register restored version if circuit breaker reverts.
- [ ] [G2-T9] Append `contract-can-i-deploy` to aggregator needs (only if precondition met).
- [ ] [G2-T10] Add evidence artifact `evidence-contract-can-i-deploy-<run_id>`.
- [ ] [G2-T11] Update `docs/ci-cd/contract-pact-broker.md` and spec.
- [ ] [G2-T12] Run `openspec validate cd-stage6-governance-pact-gates --strict`.
- [ ] [G2-T13] Validate in dry-run mode before enabling blocking.
- [ ] [G2-T14] Verify `can-i-deploy` blocks on incompatible contract (negative test).
