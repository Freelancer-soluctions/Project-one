# Stage 6 — Manifest render + apply automático (rama ECS)

> Change: `openspec/changes/cd-stage6-manifest-render/`.
> Implementación: `deploy/ecs/task-definition.staging.template.json`,
> `scripts/ci/render-task-definition.mjs` y el job `deploy-staging` de
> `.github/workflows/deploy.yml`.

## 1. Decisión del gate (A vs B, ECS vs K8s)

| Pregunta                    | Decisión (2026-12-11)                         | Motivo                                                                                                                                                                                          |
| --------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plataforma                  | **ECS Fargate**                               | Es la plataforma que ya despliega `deploy.yml` y la que provisiona C5 (`cd-stage6-iac-terraform`). Migrar a Kubernetes en Stage 6 sería cambiar de plataforma, no "renderizar un manifest".     |
| Push (A) vs pull/GitOps (B) | **Aplicar desde el pipeline (push)**          | No existe cluster K8s ni repo de config; ArgoCD/Kyverno añadirían infraestructura fuera de alcance y otro plano de rollback. La rama B queda documentada como alternativa futura, no ejecutada. |
| Render                      | **Template versionado + render determinista** | Sustituye el JSON inline de `deploy.yml`: una sola fuente, diffable y con artifact auditable. No se usa Helm (es de K8s) ni `envsubst` (rompería valores con comillas).                         |

Tareas de las ramas no elegidas: Helm (`helm/`) y config-repo/ArgoCD quedan
**bloqueadas/condicionales** en `tasks.md`; no se creó código para ellas.

## 2. Contrato del manifest

- Fuente única: `deploy/ecs/task-definition.staging.template.json`.
- Placeholders `${UPPER_SNAKE}`. El render (`scripts/ci/render-task-definition.mjs`):
  1. **Determinista**: mismas variables → mismos bytes (sin timestamps, orden
     del template preservado, `JSON.stringify(…, null, 2)` + salto final).
  2. **Fail-closed**: una variable requerida y ausente aborta nombrando la
     clave; un `${...}` residual también falla.
  3. **Solo digest**: `containerDefinitions[].image` debe cumplir
     `repo@sha256:<64 hex>`; un tag (`:latest`, `:${SHA}`) se rechaza.
  4. **Sin secretos inline**: los secretos viajan como ARNs de Secrets Manager
     (`secrets[].valueFrom`); el render no acepta valores de credenciales.

Variables de staging: `IMAGE_URI`, `EXECUTION_ROLE_ARN`, `TASK_ROLE_ARN`,
`DATABASE_URL_SECRET_ARN`, `JWT_SECRET_SECRET_ARN`,
`REFRESH_SECRETKEY_SECRET_ARN`, `AES_GCM_KEY_SECRET_ARN`,
`AWS_REGION_SECRET_ARN`, `GIT_SHA` y `AWS_REGION`. El render falla si falta
cualquiera: el template solo declara esas diez.

Render local:

```bash
node scripts/ci/render-task-definition.mjs \
  --template deploy/ecs/task-definition.staging.template.json \
  --out /tmp/task-definition.json \
  --var IMAGE_URI="...@sha256:<64 hex>" \
  --var EXECUTION_ROLE_ARN=arn:aws:iam::...:role/exec \
  --var TASK_ROLE_ARN=arn:aws:iam::...:role/task \
  --var DATABASE_URL_SECRET_ARN=arn:aws:secretsmanager:... \
  --var JWT_SECRET_SECRET_ARN=arn:aws:secretsmanager:... \
  --var REFRESH_SECRETKEY_SECRET_ARN=arn:aws:secretsmanager:... \
  --var AES_GCM_KEY_SECRET_ARN=arn:aws:secretsmanager:... \
  --var AWS_REGION_SECRET_ARN=arn:aws:secretsmanager:... \
  --var GIT_SHA="$(git rev-parse HEAD)" \
  --var AWS_REGION=us-east-1
```

`SENTRY_DSN` no está en el template: el workflow lo añade con `jq` después del
render, y solo si el ARN del secreto existe (Sentry nunca bloquea un deploy).

El health check del contenedor usa `wget` (el que trae la imagen y el mismo del
`Dockerfile`), no `curl`.

El script valida el shape mínimo (family, containerDefinitions, imagen por
digest); el resto del schema lo valida la API de ECS en
`register-task-definition`, y un campo inválido devuelve error no cero.

## 3. Cadena de confianza antes del apply

```text
build.yml (attest)  →  indexDigest atestado en GHCR
transfer-gate       →  index ↔ platform ↔ tar (config digest) verificados
ecr-push            →  digest que ECR reporta == platformDigest
deploy-staging      →  gh attestation verify (indexDigest) ANTES de registrar
render              →  imagen por digest exigida por el script
register/update     →  service + circuit breaker
```

El gate de atestación se **repite** en `deploy-staging` (no se hereda del job
anterior): `gh attestation verify "oci://<image>@<indexDigest>" --owner
<owner>`. Es fail-closed: si la attestation no existe o no coincide con el
owner, el job para antes de tocar ECS.

## 4. Apply y evidencia

`deploy-staging` renderiza a `$RUNNER_TEMP/task-definition-staging.json`,
publica el artifact `task-definition-staging-<sha>` (14 días) y registra la
revisión con `aws ecs register-task-definition --cli-input-json file://…`.
Después: migración expand-only → `update-service` → `wait services-stable` →
verificación de digest (§7 de `stage-6-deploy-staging-adjusted.md`).

Producción sigue con su JSON inline (Stage 10). Cuando se aborde Stage 10 se
reutiliza este mismo template/script con `task-definition.production.template.json`.

## 5. Rollback

| Nivel                        | Mecanismo                                                                                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy fallido               | Circuit breaker ECS `enable=true,rollback=true` (re-aserción en `update-service` y en el módulo Terraform). El servicio vuelve a la revisión anterior.                                                                    |
| Deploy exitoso con regresión | Re-ejecutar `deploy.yml` sobre el commit anterior (reconstruye/publica su digest) o `aws ecs update-service --task-definition <revisión-anterior>`. El manifest renderizado del commit queda como artifact para comparar. |
| Pipeline roto                | `gh workflow disable deploy.yml` (ver §9 del runbook).                                                                                                                                                                    |

No hay rollback de datos: las migraciones son expand-only y la fase contract es
Stage 10.
