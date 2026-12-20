# Stage 6 — Config y secretos (ECS + AWS Secrets Manager)

> Change: `openspec/changes/cd-stage6-secrets-config/`.
> Código: `infrastructure/modules/ecs` (execution/task roles),
> `infrastructure/modules/iam-oidc`, `deploy/ecs/task-definition.staging.template.json`
> y `scripts/ci/secrets-config-guard.mjs`.

## 1. Decisión de plataforma

| Pregunta              | Decisión (2026-12-11)                                          | Motivo                                                                                                                  |
| --------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ECS vs K8s            | **ECS Fargate**                                                | No hay clusters K8s provisionados (D9) y C5 aprovisiona ECS. Vault/ESO solo tiene sentido con Kubernetes.               |
| Mecanismo de secretos | **AWS Secrets Manager + ARN injection**                        | Nativo de ECS: la task definition referencia ARNs y el execution role lee el valor en el arranque. Sin agentes ni CRDs. |
| Config no secreta     | GitHub vars/environment + `environment:` de la task definition | Separación explícita: lo público no pasa por Secrets Manager.                                                           |

Rama K8s (condicional, **no implementada**): si el platform migrara, la opción
recomendada es **External Secrets Operator (OSS, Apache-2.0)** con
`ClusterSecretStore` → AWS SM, `ExternalSecret` por credencial e IRSA acotado a
`GetSecretValue`. Vault CE queda como alternativa self-hosted con licencia BSL
(no es OSS puro) y mayor carga operativa. No se crea `k8s/` en este change.

## 2. Patrón ARN-injection (ECS)

```text
GitHub Environment secret  = ARN de Secrets Manager (ej. STAGING_DATABASE_URL_SECRET_ARN)
        │
        ▼
deploy.yml render          → task definition: secrets[].valueFrom = <ARN>
        │
        ▼
ECS execution role         → secretsmanager:GetSecretValue (solo esos ARNs)
        │
        ▼
Contenedor                 → variable de entorno en el arranque
```

Invariantes:

1. **El valor nunca sale de Secrets Manager** hacia el repo, el workflow, los
   logs, el artifact del manifest ni el `environment:` de la task definition.
2. El repo y los templates solo contienen **referencias** (ARN o
   `${PLACEHOLDER}`); el render (`cd-stage6-manifest-render`) exige digest de
   imagen y no acepta valores de credenciales.
3. `containerDefinitions[].environment` es **solo config no secreta**
   (`NODE_ENV`, `PORT`, `ALGORITHM`). Un nombre sensible ahí es un bug.
4. La rotación ocurre en Secrets Manager; la task toma el valor nuevo al
   reiniciarse (los deploys recrean tasks y por tanto refrescan).

`scripts/ci/secrets-config-guard.mjs` (job `secrets` de CI) falla si un template
de `deploy/` pone un nombre sensible en `environment` sin placeholder, o si
`deploy/`/`infrastructure/` contienen una URL PostgreSQL con password,
`aws_secret_access_key` o `password/secret/token` con valor fijo.

## 3. IAM de mínimo privilegio

| Rol                                                    | Permiso                         | Alcance                                                                                      |
| ------------------------------------------------------ | ------------------------------- | -------------------------------------------------------------------------------------------- |
| Task **execution** role (`infrastructure/modules/ecs`) | `secretsmanager:GetSecretValue` | Solo `values(containerSecrets)` (los ARNs inyectados); sin `Resource: "*"`                   |
| Task role (`infrastructure/modules/ecs`)               | `secretsmanager:GetSecretValue` | Solo `app_secret_arns` (lecturas que hace la app en runtime)                                 |
| Rol de deploy (`iam-oidc`)                             | `iam:PassRole`                  | Solo los roles task/execution, con condición `iam:PassedToService = ecs-tasks.amazonaws.com` |
| Rol ECR-push                                           | push                            | Solo el repo `project-one-server`                                                            |

El execution role además lleva la policy gestionada
`AmazonECSTaskExecutionRolePolicy` (pull de ECR + logs). No se concede
`secretsmanager:*` ni wildcards de recurso. En K8s el equivalente sería IRSA con
la misma acotación.

## 4. Rotación

- Objetivo: **90 días** por secreto de aplicación. La rotación automática se
  implementa con una Lambda de rotación de Secrets Manager (follow-up; el
  proposal lo excluye de este change).
- RDS: el master lo gestiona `manage_master_user_password = true`
  (`infrastructure/modules/rds`); AWS genera y rota el secreto, y la app lo
  consume vía `DATABASE_URL` montada desde Secrets Manager (change C7, aún no
  creado: crea los secretos de aplicación).
- Cambiar un secreto no requiere deploy: el siguiente reinicio de task recoge el
  valor. Un cambio de esquema de credenciales sí es un change aparte.

## 5. Auditoría

- **CloudTrail** registra las llamadas a Secrets Manager
  (`GetSecretValue`, `PutSecretValue`, `RotateSecret`) con el principal (rol de
  task) y la hora. No se activan data events adicionales: Secrets Manager ya
  publica estas llamadas como eventos de gestión.
- Alertas recomendadas (observabilidad de seguridad, Stage 10): lecturas desde
  principal inesperado o picos de `GetSecretValue` por encima del baseline de
  arranque.
- `GetSecretValue` nunca escribe el valor en logs; los workflows no lo imprimen
  (`set -x` prohibido alrededor de variables con secretos).

## 6. Separación por entorno

| Entorno    | Secrets Manager                              | GitHub                   | IAM                                                     |
| ---------- | -------------------------------------------- | ------------------------ | ------------------------------------------------------- |
| staging    | `/project-one/staging/*` (ARNs propios)      | Environment `staging`    | Roles `project-one-gha-*` (trust `environment:staging`) |
| production | `/project-one/production/*` (ARNs distintos) | Environment `production` | Roles de prod (Stage 10)                                |

Nunca se comparte un secreto entre entornos ni se reutiliza el ARN de staging en
producción. Los nombres de los environment secrets llevan el prefijo del entorno
(`STAGING_*`, `PROD_*`) para que un `deploy.yml` que lea el prefijo equivocado
falle, no mute el entorno incorrecto.

## 7. Configuración no secreta

| Dato                     | Dónde vive                                                          | Ejemplo                                                               |
| ------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Rol OIDC, cuenta, región | GitHub **repo variables**                                           | `AWS_ROLE_ARN`, `AWS_ACCOUNT_ID`, `AWS_REGION`                        |
| URL pública de staging   | GitHub **environment secret** (no es credencial pero no se publica) | `STAGING_URL`                                                         |
| Flags de producto        | Snapshot JSON del entorno (público)                                 | `FEATURE_FLAGS` / `VITE_FEATURE_FLAGS`                                |
| Config del contenedor    | `environment:` del template renderizado                             | `NODE_ENV=staging`, `PORT=3000`                                       |
| ARNs de secretos         | GitHub **environment secrets**                                      | `STAGING_DATABASE_URL_SECRET_ARN`, `STAGING_JWT_SECRET_SECRET_ARN`, … |
| Región del contenedor    | GitHub **environment secret** `STAGING_AWS_REGION_SECRET_ARN`       | llega como `secrets[]` (`AWS_REGION`), no en `environment:`           |
| Release de Sentry        | `environment:` renderizado desde `GIT_SHA`                          | `SENTRY_RELEASE=<sha corto/largo>`                                    |

## 8. Límites con otros changes

- **C4 (feature flags):** la SDK key del servidor es un secreto más
  (`staging/feature-flags-sdk-key`) inyectado con el mismo patrón; el env ID del
  cliente es público. Este documento desbloquea el diseño de C4.1 (el secreto
  real se crea en el proveedor).
- **C6 (manifest render):** el render solo materializa ARNs; nunca valores.
- **C1 (activación):** los environment secrets `STAGING_*` se listan en
  `docs/ci-cd/stage-6-deploy-staging-adjusted.md` §2 y se consumen en
  `deploy-staging`.

## 9. Verificación

```bash
node scripts/ci/secrets-config-guard.mjs
npx vitest run --config config/vitest/vitest.scripts.config.js \
  scripts/ci/secrets-config-guard.test.mjs
```

Pendiente de AWS (no verificable en el repo): crear los secretos en Secrets
Manager, comprobar que el execution role solo lee sus ARNs, activar la rotación
de 90 días y confirmar los eventos en CloudTrail.

## 10. Producción (Stage 10 — change `cd-stage10-deploy-preconditions`)

### 10.1 Probe OIDC (captura del sub real)

El rol OIDC de producción (rol **apply**) se crea **solo** después de un job de
prueba que captura el `sub` real emitido por GitHub Actions:

1. Antes de crear el rol, ejecutar un job de prueba (p. ej. `workflow_dispatch`)
   que haga `aws sts get-caller-identity` con un rol temporal de confianza
   amplia y registre el valor de `sub` y `aud` que recibe AWS.
2. El `aud` debe ser exactamente `sts.amazonaws.com`.
3. El `sub` debe ser `repo:<owner>/<repo>:environment:production` (o
   `ref:refs/heads/main`). Si el repo se creó **después de 2026-07-15**,
   GitHub emite además IDs inmutables y el `sub` debe incluir
   `repository_owner_id` y `repository_id`:
   `repo:<owner>@<owner_id>/<repo>@<repo_id>:environment:production`.
4. Fijar en GitHub repo variables:
   - `STAGE10_OIDC_SUB`: sub capturado en el probe.
   - `STAGE10_OIDC_AUD`: `sts.amazonaws.com`.
   - `STAGE10_OIDC_PROBE_VERIFIED`: `true` (solo tras ejecutar el probe).
   - `STAGE10_REPO_CREATED_AFTER_CUTOFF`: `true` si el repo se creó después
     de 2026-07-15 (exige IDs inmutables).
5. El gate `scripts/ci/deploy-preconditions.mjs` falla cerrado si
   `STAGE10_OIDC_PROBE_VERIFIED != true`, si el `aud` no es
   `sts.amazonaws.com` o si el `sub` no es válido / le faltan IDs inmutables
   cuando aplica. Sin probe validado, el rol apply no se asume.

### 10.2 Roles separados plan (read-only) y apply (mutación)

- **Plan**: rol de solo lectura (p. ej. `AWS_PROD_PLAN_ROLE_ARN`), usado por
  `terraform plan`/lectura. No puede mutar.
- **Apply**: rol de mutación (p. ej. `AWS_PROD_APPLY_ROLE_ARN`), usado solo por
  `terraform apply` y el deploy. Se asume **solo** después del gate de Stage 9
  PASS (`cd-stage10-deploy-preconditions` corre con
  `needs: [cd-stage9-acceptance-verification]`, `if: success()`).
- En GitHub repo variables: `STAGE10_PLAN_ROLE_ARN` y
  `STAGE10_APPLY_ROLE_ARN`. Deben ser **distintos**; el gate falla cerrado si
  falta alguno o si es el mismo rol para ambos.
- Los secretos de producción llevan prefijo `PROD_*` / ARNs propios
  (`/project-one/production/*`); nunca se reutiliza un ARN de staging
  (ver §6).
- El job `cd-stage10-deploy-preconditions` no asume ninguno de los dos roles:
  solo verifica que estén configurados, sean distintos y que el rol apply se
  use tras el gate de Stage 9.
