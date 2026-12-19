# Stage 6 — Deploy a staging: activación y ajustes

Change: `openspec/changes/cd-stage6-pipeline-activation`. Alcance: re-activar y endurecer el pipeline de
`.github/workflows/deploy.yml` (Fase 1 emulada + Fase 2 AWS) sin tocar la aplicación. Este documento es la
referencia de operación del Stage 6 y la fuente de las decisiones de concurrencia, protección de entornos y
rollback que se citan en el diagrama de `docs/ci-cd/ci-cd-pipeline-empresarial.md`.

## 1. Estado verificado (read-only, 2026-12-11)

| Hecho                                  | Valor real                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| Workflow `deploy.yml`                  | `disabled_manually` (GitHub no ejecuta **ningún** trigger, ni `push` ni dispatch)        |
| `vars.AWS_ROLE_ARN` / `AWS_ACCOUNT_ID` | Ausentes. Solo existen `CI_MINIMAL` y `SIGNING_ROLLOUT_DATE` (repo-level)                |
| GitHub Environments                    | **0** (ni `staging` ni `production` existen en el repo)                                  |
| Secrets repo-level                     | `APP_ID`, `APP_PRIVATE_KEY`, `APP_SSH_KEY`, `APP_SSH_PUB`, `GEMINI_API_KEY`, `GIT_LEAKS` |
| Secrets `STAGING_*` / `PROD_*`         | Ausentes (no hay environment donde alojarlos)                                            |
| Secrets `PACT_BROKER_*`                | Ausentes                                                                                 |
| Trigger real del workflow              | `push: branches: [main]` + `workflow_dispatch` (no `workflow_run`)                       |

Consecuencia: la Fase 1 (transfer-gate → `docker-build` contra Floci + Postgres, sin AWS) está implementada pero
**no corre** porque el workflow está deshabilitado; la Fase 2 (`ecr-push` → `deploy-staging` → `deploy-production`)
está implementada y gateada por `vars.AWS_ROLE_ARN != ''`. La activación completa queda bloqueada por la provisión
AWS (hitos 5.x/6.x, fuera del repo) y por los valores de rol/ARN que solo existen tras esa provisión.

> `deploy.yml` es el último de los tres workflows `disabled_manually` (`deploy`, `preview`, `release`). Re-habilitarlo
> sin `AWS_ROLE_ARN` activa los ~20 min de validación emulada en cada push a `main` y deja los 3 jobs de Fase 2 en
> "Skipped - No AWS Config"; el orden correcto es provisionar AWS **antes** de habilitar.

## 2. Runbook de activación (orden obligatorio)

1. **Provisión AWS** (fuera del repo, hitos 5.x/6.x): ECR, rol OIDC de GitHub Actions, cluster/servicio ECS Fargate,
   VPC/ALB, RDS y los secretos en Secrets Manager. Salidas: `AWS_ROLE_ARN`, `AWS_ACCOUNT_ID`, ARNs de rol de
   ejecución/task y de cada secreto, URL de staging.
2. **Variables repo-level** (no environment-scoped: `ecr-push` gatea con `vars.AWS_ROLE_ARN` y **no** declara
   `environment:`):

   ```bash
   gh variable set AWS_ROLE_ARN    --body arn:aws:iam::<acct>:role/gha-project-one-deploy
   gh variable set AWS_ACCOUNT_ID  --body <acct>
   gh variable set AWS_REGION      --body us-east-1   # opcional; el YAML defaulta a us-east-1
   ```

3. **Environment `staging`** + secretos: `STAGING_TASK_EXECUTION_ROLE_ARN`, `STAGING_TASK_ROLE_ARN`,
   `STAGING_DATABASE_URL_SECRET_ARN`, `STAGING_JWT_SECRET_SECRET_ARN`, `STAGING_REFRESH_SECRETKEY_SECRET_ARN`,
   `STAGING_AES_GCM_KEY_SECRET_ARN`, `STAGING_AWS_REGION_SECRET_ARN`, `STAGING_URL`.
4. **Environment `production`** + secretos `PROD_*` y `PROD_URL` (mismo esquema; el workflow ya los consume).
5. **Habilitar el workflow**: `gh workflow enable deploy.yml` (o UI → Actions → CD Deploy Pipeline → Enable).
6. **Validar** con `gh workflow run deploy.yml` sobre `main` y comprobar `Transfer Package Digest Gate` →
   `Build & Validate Image (Emulated Stack)` verdes y, con AWS configurado, los 3 jobs de Fase 2 sin "Skipped".

## 3. Concurrency: `queue: max`

Los 7 jobs que comparten los grupos `deploy-staging` / `deploy-production` (`docker-build`, `ecr-push`,
`deploy-staging`, `deploy-production` y los tres `*-skipped`) usan ahora:

```yaml
concurrency:
  group: deploy-staging # o deploy-production
  queue: max
```

Decisión y matices:

- **Por qué `queue: max`.** `cancel-in-progress: false` sin `queue` usa el default `queue: single`: el grupo admite
  un run en curso y **uno** pendiente; un tercer run cancela al pendiente. Con dos commits seguidos a `main`, el
  deploy intermedio se pierde silenciosamente. `queue: max` mantiene hasta **100** pendientes y los ejecuta en serie.
- **Incompatible con `cancel-in-progress: true`.** La combinación es un error de validación de GitHub, así que
  `cancel-in-progress` se omite (default `false`, que es lo que queremos: nunca matar el deploy en curso).
- **Sin garantía FIFO.** El orden es el momento en que cada run _empieza a esperar_ en el grupo, no el del trigger;
  dos push casi simultáneos pueden intercambiarse. Con 100 pendientes, el run 101 se cancela.
- **`queue: max` es sintaxis válida de GitHub** (changelog 2026-05-07), pero el `actionlint` fijado en `mise.toml`
  (commit Go `011a6d15`, previo al soporte: rhysd/actionlint#654 sigue abierto) no la reconoce y emite
  `unexpected key "queue" for "concurrency" section`. La supresión vive en `.github/actionlint.yaml` con su
  justificación; es un falso positivo de la herramienta, no del YAML. Al actualizar actionlint, borrar esa entrada.
- **Head-of-line blocking con protection rules.** El grupo serializa _todo_ el job: si `deploy-production` espera
  aprobación manual o wait timer, los runs siguientes del mismo grupo quedan encolados detrás. Por eso staging no
  lleva wait timer y producción debe aprobarse con rapidez (ver §5).

## 4. OIDC: `id-token: write` por job, sin credenciales de larga duración

- El workflow declara solo `permissions: contents: read` a nivel de workflow; `id-token: write` aparece **solo** en
  los jobs que autentican: `ecr-push`, `deploy-staging` y `deploy-production`. Ningún job hereda el permiso.
- No hay credenciales AWS de larga duración: en `deploy.yml` solo aparecen `AWS_ACCESS_KEY_ID=test` /
  `AWS_SECRET_ACCESS_KEY=test`, y son las credenciales ficticias del emulador Floci en `docker-build` (nunca salen
  del stack emulado ni llegan a ECR). Los jobs de Fase 2 usan exclusivamente `role-to-assume` con OIDC.
- **Trust policy (lado AWS, no verificable desde el repo).** Debe acotar `sub` a
  `repo:Freelancer-soluctions/Project-one:ref:refs/heads/main` y `aud` a `sts.amazonaws.com`, sin wildcards de org
  ni de rama:

  ```bash
  aws iam get-role --role-name gha-project-one-deploy \
    --query 'Role.AssumeRolePolicyDocument.Statement[*].Condition'
  ```

- **Separación de roles.** El rol de push a ECR y el rol de deploy deben ser distintos (least privilege por job).
  Verificar policies con `aws iam list-attached-role-policies --role-name <rol>` y que ningún rol tenga
  `ecr:*` + `ecs:UpdateService` a la vez.

## 5. Environments y protection rules

| Environment  | Branch policy | Reviewers      | Wait timer | Nota                                                                   |
| ------------ | ------------- | -------------- | ---------- | ---------------------------------------------------------------------- |
| `staging`    | `main` only   | Opcional       | Sin timer  | Un timer aquí bloquea toda la cola `deploy-staging` (`queue: max`)     |
| `production` | `main` only   | ≥ 2 requeridos | 30 min     | Mientras espera aprobación, el grupo `deploy-production` queda en cola |

Los jobs ya declaran `environment: staging` y `environment: production`; crear los environments con
`gh api -X PUT repos/Freelancer-soluctions/Project-one/environments/<nombre>` (o UI) **antes** de habilitar el
workflow, porque un `environment:` inexistente se crea vacío (sin protección) al primer run.

## 6. Circuit breaker de ECS

`deploy-staging` y `deploy-production` aplican `deploymentCircuitBreaker={enable=true,rollback=true}` en
`aws ecs update-service`. Verificación (staging y producción):

```bash
aws ecs describe-services --cluster project-one-staging --services api \
  --query 'services[0].deploymentConfiguration.deploymentCircuitBreaker'
# esperado: {"enable": true, "rollback": true}
```

C5 (`cd-stage6-iac-terraform`) ya fija `deployment_circuit_breaker` con esos dos valores en
`infrastructure/modules/ecs`; el comando de arriba es la re-aserción post-`apply` (si el módulo se cambia a
`enable=false`, el deploy seguiría verde y sin rollback).

## 7. Deploy por digest (`@sha256`) y verificación post-deploy

Los deploys referencian la imagen por **digest**, nunca por tag: `project-one-server@sha256:<digest>`. El tag
`:${GITHUB_SHA}` que publica `ecr-push` existe solo para trazabilidad/rollback legible; no se publica `:latest`
(un tag móvil rompe la relación digest→commit) y ningún consumidor lo referencia.

### Digest vs índice (frontera del contrato)

| Valor            | Origen                                               | ¿Se despliega? |
| ---------------- | ---------------------------------------------------- | -------------- |
| `platformDigest` | `digest-manifest.json`, manifiesto linux/amd64       | **Sí**         |
| `indexDigest`    | `docker/build-push-action` (índice con attestations) | **Nunca**      |

`build.yml` publica en GHCR un índice multi-arquitectura con provenance/SBOM; ECR recibe **solo** el manifiesto de
plataforma, porque `ecr-push` hace `docker load` + `docker push` del tar del paquete (no del índice). Por eso el
digest del índice no existe en ECR y no se puede desplegar.

La aserción cross-registry es **por config digest y fail-closed**: el manifiesto completo cambia de media type entre
GHCR (OCI, con attestations) y ECR (Docker schema2, sin attestations), así que comparar digests de manifiesto nunca
coincide. `ecr-push` extrae el manifiesto de ECR (`aws ecr batch-get-image`) y ejecuta
`published-digest-verify.mjs` contra el `tarConfigDigest` del `digest-manifest` (el config digest del tar, que el
push preserva). Un desvío falla el job (la imagen de ECR no sería la atestada). El digest asertado que viaja como
output (`ecr-push` → `deploy-staging` → `deploy-production`) es el **digest de manifiesto reportado por ECR**
(`imageDigest`), no el `platformDigest` del gate, porque ECS resuelve el pull contra ECR.

### Verificación post-deploy (fail-closed)

Tras `aws ecs wait services-stable`, ambos deploys ejecutan `scripts/ci/deploy-digest-verify.mjs` con el estado real de
AWS y fallan el job si algo no cuadra:

1. ECR contiene el digest (`aws ecr describe-images --image-ids imageDigest=<digest>`).
2. Cada `containerDefinitions[].image` de la revisión registrada termina en `@sha256:<digest>` (un tag se rechaza).
3. El servicio apunta a la revisión registrada (un rollback del circuit breaker apunta a la anterior).
4. Todas las tasks `RUNNING` corren esa revisión (`describe-tasks` → `taskDefinitionArn`).

El test negativo (`scripts/ci/deploy-digest-verify.test.mjs`) cubre digest distinto y referencia por tag: ambos deben
fallar.

### Manifest renderizado y gate pre-apply

Desde `cd-stage6-manifest-render`, la task definition no es un JSON inline: se renderiza de
`deploy/ecs/task-definition.staging.template.json` con `scripts/ci/render-task-definition.mjs` (determinista,
imagen obligatoriamente por digest, variables ausentes = fallo) y se publica como artifact
`task-definition-staging-<sha>`. Antes de registrar la revisión, `deploy-staging` re-verifica
`gh attestation verify` del `indexDigest` atestado (fail-closed). Detalle y rollback:
[`stage-6-manifest-render.md`](stage-6-manifest-render.md).

Verificación manual tras un deploy:

```bash
aws ecs list-tasks --cluster project-one-staging --service api --desired-status RUNNING \
  --query 'taskArns[]' --output text | tr '\t' '\n' | \
while read -r task; do
  aws ecs describe-tasks --cluster project-one-staging --tasks "$task" \
    --query 'tasks[0].taskDefinitionArn' --output text
done
aws ecs describe-task-definition --task-definition <revision-arn> \
  --query 'taskDefinition.containerDefinitions[0].image' --output text
# esperado: ...project-one-server@sha256:<platformDigest del gate>
```

### Secretos y configuración

Los `STAGING_*` del paso 3 de §2 son **ARNs de Secrets Manager**, no valores: el execution role de la task los
resuelve en el arranque y el render los inyecta como `secrets[].valueFrom` (el `environment:` del manifest solo
lleva config pública). Patrón completo, IAM de mínimo privilegio, rotación (90 días), auditoría CloudTrail,
separación staging/prod y guard de CI: [`secrets-management.md`](secrets-management.md).

## 8. Pact: `can-i-deploy` / `record-deployment` (diferido)

Precondición no cumplida hoy: no existen `PACT_BROKER_BASE_URL` ni `PACT_BROKER_TOKEN` a nivel repo y no hay
consumidor externo registrado, así que no se añaden jobs de contrato a `deploy.yml` (task 6.1 → 6.3). La activación
por entorno pertenece a `docs/ci-cd/contract-pact-broker.md`; cuando exista broker, `can-i-deploy --to-environment
staging` va antes de `Register task definition` y `record-deployment` después del smoke, sin cambiar el resto del
flujo.

## 9. Rollback de la activación

1. `gh workflow disable deploy.yml` — detiene todo el pipeline sin tocar código (estado `disabled_manually`).
2. `gh variable delete AWS_ROLE_ARN` — devuelve los 3 jobs de Fase 2 a "Skipped - No AWS Config".
3. Revertir el bloque `concurrency` a `cancel-in-progress: false` si `queue: max` no estuviera disponible en la
   cuenta (el YAML volvería al comportamiento previo: un pendiente).
4. El rollback no toca datos: la activación solo lee artefactos, publica una imagen y actualiza la task definition
   del servicio; un deploy fallido lo revierte el circuit breaker (§6) y el servicio conserva la revisión anterior.

## 9b. TESTING — Deployment Smoke Test (change `cd-stage6-deployment-smoke`)

Una sola pasada externa (dominio + TLS + WAF) después de actualizar el servicio:

| Check            | Contrato                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`    | 200 (liveness + DB)                                                                                                             |
| `GET /ready`     | 200 solo si `_prisma_migrations` no tiene pendientes excluyendo `rolled_back_at` (raw query, timeout 1 s, tabla ausente => 503) |
| digest           | el `image` de la revisión registrada == `EXPECTED_DIGEST` (fail-closed)                                                         |
| `migrate status` | task one-off ECS con la misma red del servicio, exit 0                                                                          |
| TLS              | certificado con ≥ 7 días restantes (SNI; cualquier error TLS falla)                                                             |
| read             | `GET /version` 200 (sin auth)                                                                                                   |
| canary           | opcional, `CANARY_ENABLED=true` (default off)                                                                                   |

**Frontera Stage 6 vs Stage 7**: este smoke verifica que el deploy aterrizó y sirve; los journeys de usuario son la
Smoke Suite de Stage 7 (`npm run test:smoke`), que sigue separada en el mismo job. El `healthCheck` de ECS sigue en
`/health` (liveness) para no reiniciar tasks durante `migrate deploy`. El agregador `stage6-testing-complete` es
estricto (ningún skip autorizado) y debe bindearse al ruleset `21227644` (acción manual).

**Frontera Stage 6 vs Stage 10 TESTING**: el deployment smoke de Stage 6 (health/digest/migraciones/TLS) verifica que
el deploy aterrizó. Los **Production Smoke Tests** de Stage 10 (`@smoke-prod`, solo lectura, ruta pública real)
verifican el release YA promovido al 100% y aportan lo que solo existe en producción (DNS, certificado, CDN/ALB,
configuración, secretos, integraciones reales). No se repiten: Stage 6 no ejecuta journeys de usuario y Stage 10 no
re-verifica health/digest/migraciones. Ver `docs/ci-cd/ci-cd-pipeline-empresarial.md` §14.10.

## 9c. SECURITY — gates de Stage 6

| Gate                     | Qué verifica                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Dónde                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| IaC plan scan            | que `Terraform: Static` y `Terraform: Plan + plan-scan` pasaron para el commit desplegado (Checks API, fail-closed). Si el commit no tocó `infrastructure/**`, `terraform.yml` o `.config/.checkov.yml`, no hay scan que exigir (skip explícito). El plan corre también en `push` (el deploy no ocurre en PR). En un push ambos workflows arrancan a la vez: el gate reintenta mientras los checks estén pendientes (exit 2, 20 × 30 s) y corta en el acto con un check fallido (exit 1). | job `iac-plan-scan-verify` → agregador `stage6-security-complete` en `deploy.yml` |
| Drift                    | `terraform plan -refresh-only -detailed-exitcode` nocturno; exit 2 bloquea (o alerta con `DRIFT_MODE=alert`)                                                                                                                                                                                                                                                                                                                                                                              | `.github/workflows/infrastructure-drift.yml` (ver `stage-6-drift-detection.md`)   |
| Datos sin PII            | muestra de CI sin email/teléfono/RFC/CURP                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `scripts/ci/masked-data-verify.mjs` (ver `stage-6-masked-data.md`)                |
| Controles K8s (S3/S4/S5) | N/A: el runtime es ECS, no Kubernetes                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `stage-6-kubernetes-controls-n-a.md`                                              |

`stage6-security-complete` es estricto (ningún skip autorizado) y se cablea a
`deploy-staging.needs`: si el scan IaC no está verde, el deploy no avanza. Con
`TF_PLAN_ENABLED != true` el job informa y no bloquea (prerequisito C5).

**Ownership (S1):** `cd-stage6-security-iac-plan-scan` es el único owner del mode
`stage6-security` y del agregador inicial `stage6-security-complete`
(`needs: [iac-plan-scan-verify]`). S2–S5 (drift, posture, masked-data, pact)
solo añaden su job al `needs` del agregador; no crean un segundo agregador ni un
segundo mode.

## 9d. GOVERNANCE — gates pre-deploy (change `cd-stage6-governance-attestation-verify`)

Tres gates pre-deploy, todos fail-closed, ejecutados antes de `update-service`:

| Gate                     | Qué verifica                                                                                                              | Herramienta                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Attestation verify       | Que las 3 attestations de Stage 5 (provenance, SBOM SPDX, SBOM CycloneDX) existen y son válidas para el digest desplegado | `gh attestation verify --repo ... --signer-workflow ... --source-ref refs/heads/main --deny-self-hosted-runners` (+ `--predicate-type` para SBOMs) |
| can-i-deploy (Pact)      | Que el contrato es compatible con el broker                                                                               | `npx pact-broker can-i-deploy` (solo si hay consumidor externo + Broker)                                                                           |
| record-deployment (Pact) | Registra el despliegue en el broker                                                                                       | `npx pact-broker record-deployment` (post-smoke, advisory)                                                                                         |

El agregador `stage6-governance-complete` (mode `stage6-governance`, estricto, sin skips) se cablea a
`deploy-staging.needs`. Reglas de ownership: G1 posee el mode y el agregador inicial
(`needs: [attestation-verify]`); G2 (pact) y G3 (deployment registration) solo añaden
sus jobs al `needs`.

**Precondición para attestation verify:** repo público o GitHub Enterprise Cloud.
Si no aplica → rama B de Stage 5 (cosign keyless o clave propia).

**Ruleset binding:** `stage6-governance-complete` → ruleset 21227644 (acción manual del owner).

## 9e. GOVERNANCE — Deployment registration (change `cd-stage6-governance-deployment-registration`)

Step advisory en `deploy-staging` que registra el deployment en GitHub con URL externa + log URL:

- `deployments: write` en el job (permiso mínimo).
- Guard `if: env.STAGING_URL != ''` (skip si no hay URL — repo privado + Free).
- `continue-on-error` por defecto (advisory); toggle `DEPLOYMENT_REGISTRATION_BLOCKING=true` para bloquear.
- API: `listDeployments` (buscar por environment+ref) → `createDeployment` si no existe → `createDeploymentStatus` con `external_url` + `log_url`.
- No se cablea al agregador `stage6-governance-complete` (control advisory, no bloqueante).

## 10. Referencias

- Changes: `openspec/changes/cd-stage6-pipeline-activation/{proposal,tasks}.md` y
  `openspec/changes/cd-stage6-deploy-by-digest/{proposal,tasks}.md`.
- Diagrama y orden del Stage 6: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (STAGE 6 / §24.3 concurrency).
- Estado de workflows y toggles: `docs/CONTEXT-CICD.md` §3.5 y §5.9.
- Arquitectura AWS, trust policy OIDC y procedimientos de rollback: `docs/ci-cd/aws-deploy-architecture.md`.
- Migraciones expand-only y one-off task: `docs/ci-cd/stage-6-db-migrations.md`.
- Render del manifest ECS, gate de atestación y rollback: `docs/ci-cd/stage-6-manifest-render.md`.
- Gestión de secretos/config (ARN injection, IAM, rotación): `docs/ci-cd/secrets-management.md`.
- Contrato diferido: `docs/ci-cd/contract-pact-broker.md`.
