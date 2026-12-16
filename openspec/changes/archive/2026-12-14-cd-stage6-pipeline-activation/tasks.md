# Change: cd-stage6-pipeline-activation

> Estado 2026-12-11: la parte **en repo** (concurrency `queue: max`, reglas de actionlint, documentación y auditorías
> estáticas) está implementada. Las tareas de **GitHub/AWS** siguen abiertas: no hay provisión AWS en la cuenta
> (0 environments, `AWS_ROLE_ARN`/`AWS_ACCOUNT_ID` ausentes, sin secretos `STAGING_*`), y habilitar el workflow sin
> ese sustrato solo añadiría ~20 min de validación emulada por push con la Fase 2 en "Skipped". Runbook completo y
> estado verificado en `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.

## Tasks

### 1. Re-enable deploy workflow

- [ ] 1.1 Remove `disabled_manually` from `deploy.yml` in GitHub (Settings → Actions → Workflows → enable).
  - **Pendiente (operativo).** Verificado hoy por API: `state=disabled_manually`. Se habilita con
    `gh workflow enable deploy.yml` **después** de 1.2/1.3 y de crear los environments (§2 del runbook).
- [ ] 1.2 Populate `vars.AWS_ROLE_ARN` and `vars.AWS_ACCOUNT_ID` as **repository-level** variables (not environment-scoped; `ecr-push` gates on `vars.AWS_ROLE_ARN` without an `environment:` block).
  - **Pendiente (bloqueado por AWS).** Verificado: repo vars actuales = `CI_MINIMAL`, `SIGNING_ROLLOUT_DATE`; los ARNs
    no existen hasta provisionar ECR/rol OIDC/ECS (hitos 5.x/6.x).
- [ ] 1.3 Populate all `STAGING_*` secrets in GitHub Environment `staging` (execution role, task role, DB URL secret ARN, JWT secret ARN, refresh secret ARN, AES-GCM key ARN, AWS region secret ARN) and `STAGING_URL`.
  - **Pendiente (bloqueado por AWS).** No hay environment `staging` (0 environments) ni ARNs de Secrets Manager.
- [x] 1.4 Verify `deploy.yml` triggers on `workflow_run` after CI completes on `main`.
  - **Desviación:** el workflow **no** usa `workflow_run`; dispara con `push: branches: [main]` +
    `workflow_dispatch`, y protege el orden real con `transfer-gate` (polling acotado del run de Build del mismo SHA,
    fail-closed) más `needs: [docker-build, transfer-gate]`. Se documenta el trigger real; no se cambia a
    `workflow_run` porque el gate ya resuelve el mismo problema sin acoplar a un workflow concreto.

### 2. Concurrency (queue: max)

- [x] 2.1 In `deploy.yml`, replace `cancel-in-progress: false` with `queue: max` in the `deploy-staging` job concurrency block.
- [x] 2.2 Apply the same change to `deploy-production` job.
  - **Nota:** se aplicó a los **7** bloques que comparten esos grupos (`docker-build`, `ecr-push`, `deploy-staging`,
    `deploy-production` y los tres `*-skipped`). Si solo se cambiara el job de deploy, los runs seguirían perdiéndose
    al entrar por los jobs previos del mismo grupo.
- [x] 2.3 Verify `queue: max` is NOT combined with `cancel-in-progress: true` (GitHub validation error).
  - Verificado: no queda ningún `cancel-in-progress` en `deploy.yml`; el key se omite (default `false`).
- [x] 2.4 Run actionlint to validate the workflow syntax (recent feature).
  - Verificado con el actionlint fijado en `mise.toml` (go `011a6d15`): da
    `unexpected key "queue" for "concurrency" section` porque ese build es anterior al soporte (rhysd/actionlint#654
    sigue abierto). `queue: max` **sí** es sintaxis válida de GitHub (GA 2026-05-07); se añadió la supresión
    justificada en `.github/actionlint.yaml` y `actionlint` sale 0 en todos los workflows. Sin la supresión, el job
    bloqueante `actionlint-advisory` fallaría en CI.
- [x] 2.5 Document the choice (`queue: max` vs `cancel-in-progress: false`) and the interaction with protection rules (head-of-line blocking) in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.
  - Creado el documento (también resuelve la referencia pendiente desde `ci-cd-pipeline-empresarial.md`); §3 cubre
    `queue: single` vs `max`, incompatibilidad con `cancel-in-progress: true`, FIFO no garantizado, tope de 100 y
    head-of-line blocking con aprobaciones/timers.

### 3. OIDC audit (per-job + trust policy)

- [x] 3.1 Verify `id-token: write` is declared at job level (not workflow level) in `ecr-push`, `deploy-staging`, `deploy-production`.
  - Verificado en el YAML: workflow-level solo `contents: read`; `id-token: write` únicamente en esos 3 jobs.
- [x] 3.2 Verify no long-lived AWS credentials (access key/secret) exist in workflow env or GitHub secrets for deploy jobs.
  - Verificado: los únicos `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` son `test`/`test` del emulador Floci en
    `docker-build`; los secrets del repo no incluyen credenciales AWS.
- [ ] 3.3 Verify AWS IAM trust policy scopes `sub` to `repo:Freelancer-soluctions/Project-one:ref:refs/heads/main` and `aud=sts.amazonaws.com` (not org-wildcard).
  - **Pendiente (lado AWS, no verificable desde el repo).** Comando en §4 del runbook
    (`aws iam get-role --query Role.AssumeRolePolicyDocument`); requiere que el rol exista.
- [ ] 3.4 Verify role separation: ECR-push role ≠ deploy role (least privilege per job).
  - **Pendiente (lado AWS).** Hoy los 3 jobs asumen el mismo `vars.AWS_ROLE_ARN`, así que la separación no está
    implementada; requiere dos roles y variables distintas (cambio en YAML cuando existan).

### 4. GitHub Environments & protection rules

- [ ] 4.1 Configure Environment `staging`: branch restriction (`main` only). Optional: required reviewers without wait timer (to avoid head-of-line blocking with `queue: max`).
- [ ] 4.2 Configure Environment `production`: required reviewers (min 2), wait timer (30 min), branch restriction (`main` only).
  - **Pendiente (operativo).** 0 environments creados. La configuración objetivo y su interacción con `queue: max`
    están en §5 del runbook; crear los environments **antes** de habilitar el workflow evita que GitHub los cree
    vacíos (sin protección) en el primer run.
- [x] 4.3 Verify `environment: staging` and `environment: production` are referenced in the respective jobs.
  - Verificado en `deploy-staging` y `deploy-production`.
- [ ] 4.4 Verify branch protection ruleset on `main` includes `deploy.yml` required status checks.
  - **Pendiente por diseño:** el ruleset 21227644 solo exige los checks de PR (`verify-signatures`, `commit-lint`);
    los checks de deploy corren post-merge y no son condiciones de merge. Se deja abierto hasta decidir si se quiere
    un check de deploy en el ruleset (requiere que se reporte al menos una vez).
- [x] 4.5 Document the interaction between protection rules and `queue: max` (head-of-line blocking).
  - §3 y §5 de `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.

### 5. Circuit breaker verification

- [ ] 5.1 Verify ECS service `deploymentCircuitBreaker={enable:true,rollback:true}` via `aws ecs describe-services` (staging).
- [ ] 5.2 Verify the same for production ECS service.
  - **Pendiente (bloqueado por AWS):** no hay clusters ECS provisionados. El workflow ya envía
    `--deployment-configuration "deploymentCircuitBreaker={enable=true,rollback=true}"` en ambos deploy jobs.
- [x] 5.3 Document the verification command and how it's re-asserted once C5 (Terraform) lands.
  - §6 del runbook (comando + expectativa + re-aserción en el módulo ECS de C5).

### 6. Pact gates precondition check (deferred activation)

- [x] 6.1 Verify whether Pact Broker is configured (`PACT_BROKER_BASE_URL`/`PACT_BROKER_TOKEN` secrets exist). If unmet → no Pact jobs added (per `ci-contract-pact-broker` spec "Precondición de activación").
  - Verificado: los secrets no existen (repo-level: sin `PACT_BROKER_*`; no hay environments). Precondición no cumplida.
- [x] 6.2 If precondition is met: add `can-i-deploy --to-environment staging` (pre-deploy) and `record-deployment` (post-deploy) steps.
  - **Parcialmente implementado (guardado):** el paso `can-i-deploy (staging)` está cableado en
    `deploy-staging` pero con `if: secrets.PACT_BROKER_BASE_URL != ''`, por lo que queda inerte
    mientras la precondición no se cumpla (broker/consumer/pacts ausentes). No hay `record-deployment`
    (post-deploy) todavía; se activará junto con `ci-contract-pact-broker` cuando exista broker.
- [x] 6.3 If precondition is unmet: document the deferral and reference the dedicated change (`ci-contract-pact-broker` or future C8).
  - §7 del runbook (`docs/ci-cd/stage-6-deploy-staging-adjusted.md`) + `docs/ci-cd/contract-pact-broker.md`.

### 7. Rollback plan

- [x] 7.1 Document rollback procedure: re-disable workflow (`disabled_manually`) + revert `AWS_ROLE_ARN` if activation fails.
  - §9 del runbook (`gh workflow disable` → `gh variable delete AWS_ROLE_ARN` → revertir `concurrency` si hiciera falta).
- [x] 7.2 Ensure all changes are reversible without data loss.
  - Verificado: la activación solo lee artefactos, publica imagen y registra/actualiza task definition; el circuit
    breaker revierte el deploy y el servicio conserva la revisión anterior. El cambio en repo es una sola key de YAML
    - una entrada de supresión en `.github/actionlint.yaml`.

### 8. Verification

- [x] 8.1 Run `openspec validate cd-stage6-pipeline-activation --strict` and confirm no errors.
- [ ] 8.2 Run `deploy.yml` end-to-end after a merge to `main` and confirm green.
  - **Pendiente:** requiere habilitar el workflow (1.1), y la Fase 2 requiere AWS (1.2/1.3). La Fase 1 se puede
    validar con un `workflow_dispatch` en cuanto se habilite el workflow.
- [ ] 8.3 Verify `queue: max` behavior: push two commits quickly and confirm both deploy.
  - **Pendiente:** depende de 8.2.
- [ ] 8.4 Verify circuit breaker triggers rollback on a simulated failed deploy (optional, staging only).
  - **Pendiente:** depende de AWS (5.1/5.2).
