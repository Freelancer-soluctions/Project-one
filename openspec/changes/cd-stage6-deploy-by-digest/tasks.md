# Change: cd-stage6-deploy-by-digest

> Estado 2026-12-11: la parte **en repo** (plumbing del digest, deploy por digest, verificación post-deploy
> fail-closed y documentación) está implementada y verificada con tests de `scripts/ci`. Las tareas de **runtime**
> (5.1/5.2) siguen abiertas: requieren el sustrato AWS de C1 y un merge a `main` con el workflow habilitado.
> Contrato y comandos de verificación en `docs/ci-cd/stage-6-deploy-staging-adjusted.md` §7.

## Tasks

### 1. Digest plumbing (prerequisite)

- [x] 1.1 Export `image` and `platform-digest` as job-level outputs from `transfer-gate` in `deploy.yml`.
  - `transfer-gate.outputs.image` y `.platform-digest` salen del step `pkg`, que lee `digest-manifest.json`
    (`.image` / `.platformDigest`). El step de verificación siguiente (`verify-transfer-digest.mjs
--package-manifest`) deja ese manifiesto como fail-closed: si `platformDigest` falta o no coincide con el
    registry, el job muere antes de publicar el output.
- [x] 1.2 In `ecr-push`, assert pushed config digest == gate `tarConfigDigest` (fail-closed, config-digest binding, not full manifest digest). Export the pushed digest as job output.
  - Step `Push image from transfer package to ECR` (id `push`): tras `docker push`, lee
    `aws ecr describe-images --image-ids imageTag=${GITHUB_SHA}` (digest autoritativo de ECR, no el stdout de
    `docker push`) y ejecuta `node scripts/ci/deploy-digest-verify.mjs --expected-digest
${{ needs.transfer-gate.outputs.platform-digest }} --pushed-digest "$PUSHED_DIGEST"`. Cualquier desvío → exit 1.
    El digest asertado se publica como `ecr-push.outputs.digest`.
- [x] 1.3 Verify `deploy-staging` and `deploy-production` can read `needs.ecr-push.outputs.digest` (they already `needs: ecr-push`).
  - `deploy-staging` es `needs: ecr-push` y lo lee directo. `deploy-production` es `needs: deploy-staging` (no
    ecr-push), así que `deploy-staging` lo re-expone como `outputs.digest` y producción lee
    `needs.deploy-staging.outputs.digest`. Validado por `actionlint` (un `needs.ecr-push` desde producción es error
    de expresión).
- [x] 1.4 Document the concrete digest path: `platformDigest` from `digest-manifest.json` (linux/amd64 manifest), produced by `build.yml` `transfer-package` (lines 1316-1339), downloaded by `deploy.yml` transfer-gate (line 119).
  - Documentado en el bloque `transfer-gate` de `deploy.yml` (outputs) y en
    `docs/ci-cd/stage-6-deploy-staging-adjusted.md` §7 ("Digest vs índice"). `build.yml` genera el manifiesto en el
    step `Generate digest-manifest.json` de `transfer-package`; `deploy.yml` lo baja con
    `gh run download ... --name transfer-package`.

### 2. Deploy by digest

- [x] 2.1 In `deploy-staging`, change `register-task-definition` image from `repo:${GITHUB_SHA}` to `repo@sha256:<platformDigest>` (from `needs.ecr-push.outputs.digest`).
  - `"image": ".../project-one-server@${IMAGE_DIGEST}"` con `IMAGE_DIGEST: ${{ needs.ecr-push.outputs.digest }}`
    (incluye el prefijo `sha256:`).
- [x] 2.2 Apply the same change to `deploy-production`.
  - Igual, con `IMAGE_DIGEST: ${{ needs.deploy-staging.outputs.digest }}` (mismo digest ya asertado).
- [x] 2.3 Remove the `latest` tag push from `ecr-push` (lines ~430, ~432). Keep `:${GITHUB_SHA}` tag for traceability.
  - `ecr-push` solo hace `docker tag/push "${ECR_REPO}:${GITHUB_SHA}"`. También se eliminó el `docker tag "$SRC"
project-one-server:latest` del job `docker-build` (tag local muerto: el stack emulado corre por
    `:${GITHUB_SHA}`), para que no quede ningún `:latest` en el workflow.
- [x] 2.4 Update the comment at line ~466 referencing `latest`.
  - El comentario del step de push documenta que `:${GITHUB_SHA}` es solo trazabilidad y que no se publica
    `:latest`; el comentario de `docker-build` lo repite.

### 3. Post-deploy verification (fail-closed, robust)

- [x] 3.1 Verify ECR has the digest (`aws ecr describe-images --image-ids imageDigest=<digest>`).
  - Step `Verify deployed digest` (staging y producción) → `verifyEcrImage` en
    `scripts/ci/deploy-digest-verify.mjs`: busca `imageDigest === expectedDigest` en `imageDetails`.
- [x] 3.2 Verify the task-def revision in use matches the expected digest (`describe-tasks` → `taskDefinitionArn`).
  - `aws ecs list-tasks --desired-status RUNNING` + `aws ecs describe-tasks`; `verifyRunningTasks` exige que TODAS
    las tasks corran `taskDefinitionArn === $TASK_DEF_ARN`. Además `verifyTaskDefinitionImage` exige
    `containerDefinitions[].image` terminado en `@sha256:<expectedDigest>` (un tag se rechaza) y
    `verifyServiceTaskDefinition` exige que el servicio apunte a esa revisión.
- [x] 3.3 Verify service stability (`aws ecs wait services-stable`).
  - Ya existía en ambos jobs y se mantiene ANTES de la verificación de digest.
- [x] 3.4 Fail the job if any verification fails (no silent pass).
  - `set -euo pipefail`, la CLI sale con 1 ante cualquier error y falla también si no puede leer una respuesta JSON.
    Una lista de tasks vacía aborta con `::error::` explícito.
- [x] 3.5 Negative test: mismatched digest must fail the deploy (verify fail-closed behavior).
  - `scripts/ci/deploy-digest-verify.test.mjs`: digest distinto en task definition, referencia por tag, digest
    truncado, servicio con revisión anterior (circuit breaker), task RUNNING con revisión anterior, ECR sin el
    digest, y CLI con exit 1. 25 tests.

### 4. Documentation

- [x] 4.1 Update `docs/backend/server-bootstrap-env-vars.md:139` (remove `:latest` reference).
  - Ahora: "Tag local `project-one-server:${GITHUB_SHA}` (sin `:latest`; el deploy de Fase 2 usa el digest
    `@sha256`)".
- [x] 4.2 Update `docs/learning/ci-cd/13-deploy-yml-walkthrough.md` (lines 301-350) to reflect digest-only deploy.
  - §3.1 (push desde el `transfer-package` + aserción de digest), §3.5 reescrita ("El push y el deploy por DIGEST":
    tabla tag vs digest, frontera `platformDigest`/`indexDigest`, verificación post-deploy) y §2.4 sin `latest`.
- [x] 4.3 Document the digest-vs-index boundary in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`: digest = `platformDigest` from `digest-manifest.json`, never `indexDigest`; comparison manifest-to-manifest, fail-closed.
  - Nueva §7 con la tabla `platformDigest` (se despliega) vs `indexDigest` (nunca), el porqué (ECR recibe solo el
    manifiesto de plataforma vía `docker load` + push del tar) y la lista de verificaciones post-deploy.
- [x] 4.4 Verify no consumer references `:latest` tag (grep repo + AWS-side lifecycle rules).
  - `grep -rn ":latest"` en `docs .github scripts`: los workflows/scripts no referencian `:latest` para
    project-one-server. Solo quedan ejemplos didácticos (`aws-cd-learning-path.md` con Floci en
    `localhost:4566`, guías de terceros). Lifecycle rules de ECR: no hay IaC aplicada todavía (C1/C5 pendientes);
    cuando se cree el repo, la regla de expiración debe basarse en `tagStatus`/`imageCountedBytes`, no en `latest`.

### 5. Verification

- [ ] 5.1 Run `deploy.yml` end-to-end after a merge to `main` and confirm green.
  - **Pendiente (runtime).** Bloqueado por C1: `deploy.yml` está `disabled_manually` y no hay variables
    `AWS_ROLE_ARN`/`AWS_ACCOUNT_ID`, environments ni secretos `STAGING_*`. Runbook:
    `docs/ci-cd/stage-6-deploy-staging-adjusted.md` §2.
- [ ] 5.2 Verify the digest in the running ECS task matches the gate digest (manual check).
  - **Pendiente (runtime).** Comando listo en §7 del runbook (`describe-tasks` → `taskDefinitionArn` →
    `describe-task-definition` → `containerDefinitions[0].image`).
