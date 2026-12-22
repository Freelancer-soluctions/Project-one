# Stage 6 — Infrastructure as Code (Terraform) para staging

> Change: `openspec/changes/cd-stage6-iac-terraform/`.
> Código: `infrastructure/` (Terraform 1.9.8, pineado en `mise.toml`).
> CI/CD: `.github/workflows/terraform.yml`.
> Política de scan: `.config/.checkov.yml`.

## 1. Alcance

Stage 6 codifica en Terraform la infraestructura de **staging** que hasta ahora
se creaba a mano (decisión D9 "consola primero"): VPC, ALB + WAF, ECS, RDS,
ECR, IAM OIDC, ACM y el backend de estado. También deja el carril de
**plan → scan → apply** con revisión humana.

Fuera de alcance: producción (Stage 10), cron de drift (Stage 10), Infracost,
creación de secretos de aplicación (C7), hosting de Unleash (C4) y EKS (C6).

> **Producción (Stage 10 DEPLOY box, §14.9):** el apply de producción usa `terraform plan -out`
> → `terraform show` del plan guardado (evidencia) → `apply` SOLO de ese binario. Aplicar un plan
> guardado no pide confirmación: el gate es el record PASS de Stage 9, no el prompt. Si el plan
> incluye destroy/replace, se detiene y exige confirmación explícita. Credenciales de plan y de
> apply separadas.

```text
infrastructure/
├── bootstrap/            # one-off: S3 state + DynamoDB locks (state local)
├── modules/              # vpc, security-groups, ecr, alb, waf, ecs, rds, iam-oidc, acm
└── envs/staging/         # stack que consume los módulos (backend S3)
```

## 2. Decisiones

| Decisión                       | Elegido                                                                       | Motivo                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directorio                     | `infrastructure/`                                                             | Separa IaC de código y del árbol `apps/`; coincide con §32.9 del PRD.                                                                                                                                                        |
| Separación de entornos         | **Un directorio por entorno** (`envs/<env>`), no workspaces                   | State y backend independientes, plan legible por entorno y sin `terraform workspace select` oculto. Workspaces comparten el mismo backend/key base y facilitan un apply al entorno equivocado. Stage 10 clona el directorio. |
| Backend                        | S3 (`project-one-terraform-state`) + DynamoDB (`project-one-terraform-locks`) | Versionado, SSE, public access block y locking; nombres fijos porque un backend no admite variables.                                                                                                                         |
| Credenciales de RDS            | `manage_master_user_password = true`                                          | La contraseña la genera/rota AWS en Secrets Manager: nunca hay credenciales en tfvars ni en el state.                                                                                                                        |
| Provider AWS                   | `~> 5.0`                                                                      | Compatible con `manage_master_user_password` y `aws_vpc_security_group_*_rule`.                                                                                                                                              |
| Multi-AZ / deletion protection | staging: Single-AZ, protección on                                             | Coste de staging; prod sube Multi-AZ en Stage 10.                                                                                                                                                                            |
| Tags                           | `default_tags` del provider                                                   | Todo recurso nace con Project/Environment/ManagedBy/Stack.                                                                                                                                                                   |

### DNS / TLS / WAF

- **WAF es siempre un recurso IaC** (`modules/waf`), asociado al ALB por
  `waf_acl_arn`. No se condiciona a la existencia de dominio: si se confundiera
  con la decisión DNS, el WAF podría desaparecer en silencio (riesgo H3).
- **ACM** se crea solo si `domain_name != null`. Con `route53_zone_id` propio,
  el módulo crea los registros de validación DNS y espera la validación; con
  **dominio compartido** (`route53_zone_id = null`) el certificado queda
  pendiente y el módulo **emite `domain_validation_options`** para que el stack
  DNS dueño de la zona cree los registros. El ALB no asocia el certificado
  hasta que existe: con dominio el 80 redirige a 443 (TLS 1.2+), sin dominio
  sirve HTTP en staging.
- **Regla de dominio compartido:** si el dominio no pertenece a este stack, DNS
  vive en su propio stack; este stack nunca crea la hosted zone. Es la política
  que se reutiliza en producción.

## 3. Módulos y paridad con el deploy

| Módulo            | Recursos clave                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vpc`             | VPC /16, 2 AZs, subredes public/app/data, NAT por AZ, flow logs a CloudWatch, SG default cerrado                                                                              |
| `security-groups` | `sg-alb` (80/443 público), `sg-ecs-tasks` (3000 desde ALB, 5432 a RDS, 443 egress), `sg-rds` (5432 solo desde tasks)                                                          |
| `alb`             | ALB idle timeout 65 s (Socket.IO), target group sticky 1 h, health check `/health`, listeners HTTP/HTTPS, WAF association                                                     |
| `waf`             | WAFv2 regional: CommonRuleSet, KnownBadInputs, rate limit 2000/5 min por IP, logs con retención 365 d                                                                         |
| `ecs`             | Cluster (Container Insights), task definition Fargate (logs + secrets), service con **circuit breaker enable+rollback** y `ignore_changes = [task_definition, desired_count]` |
| `rds`             | PostgreSQL 16, cifrado, backups, `force_ssl=1`, IAM auth, Enhanced Monitoring, Performance Insights                                                                           |
| `ecr`             | Repo `project-one-server`, scan on push, lifecycle 30 imágenes / untagged 7 d                                                                                                 |
| `iam-oidc`        | Provider GitHub + 3 roles: `ecr-push` ≠ `deploy` ≠ `terraform-apply`                                                                                                          |
| `acm`             | Certificado + validación DNS opcional                                                                                                                                         |

**Circuit breaker:** el módulo ECS fija `enable = true` y `rollback = true`. Es
el mismo contrato que asume `deploy.yml` (update-service + force-new-deployment
confían en el rollback del servicio); si alguien lo apaga en Terraform, el
workflow de deploy sigue pareciendo verde y no hay rollback. Revisar en cada
cambio del módulo.

**Drift service ↔ deploy:** `task_definition` y `desired_count` los gestiona el
pipeline (registra revisiones por digest y escala). Terraform los ignora tras
el primer apply; sin ese `ignore_changes` cada plan post-deploy mostraría un
cambio que revertiría el release.

## 4. Import de lo creado por consola (obligatorio antes de aplicar)

Riesgo H1: un `apply` sobre recursos ya existentes sin importar intenta
**crearlos** y, si el nombre coincide, falla; en RDS puede llegar a
destruir/recrear. Regla: **prohibido `apply` hasta que el plan post-import
muestre solo cambios intencionados.**

```bash
cd infrastructure/envs/staging
mise exec -- terraform init
mise exec -- terraform plan -no-color          # 1) drift report inicial
```

Con el listado de recursos de consola, importar cada uno (los IDs se obtienen
de la consola o `aws ... describe-*`):

```bash
# Red
terraform import module.vpc.aws_vpc.main vpc-xxxxxxxx
terraform import 'module.vpc.aws_subnet.public[0]' subnet-xxxxxxxx
terraform import 'module.vpc.aws_subnet.private_app[0]' subnet-xxxxxxxx
terraform import 'module.vpc.aws_subnet.private_data[0]' subnet-xxxxxxxx
terraform import module.vpc.aws_internet_gateway.main igw-xxxxxxxx
terraform import 'module.vpc.aws_nat_gateway.main[0]' nat-xxxxxxxx
terraform import 'module.vpc.aws_eip.nat[0]' eipalloc-xxxxxxxx
terraform import module.vpc.aws_route_table.public rtb-xxxxxxxx
terraform import module.vpc.aws_default_security_group.this sg-xxxxxxxx

# Security groups
terraform import module.security_groups.aws_security_group.alb sg-xxxxxxxx
terraform import module.security_groups.aws_security_group.ecs_tasks sg-xxxxxxxx
terraform import module.security_groups.aws_security_group.rds sg-xxxxxxxx

# ECR / ALB / WAF / ACM
terraform import module.ecr.aws_ecr_repository.server project-one-server
terraform import module.alb.aws_lb.this arn:aws:elasticloadbalancing:...
terraform import module.alb.aws_lb_target_group.api arn:aws:elasticloadbalancing:...
terraform import module.waf.aws_wafv2_web_acl.this <id>/<name>/REGIONAL
terraform import module.acm[0].aws_acm_certificate.this arn:aws:acm:...

# ECS
terraform import module.ecs.aws_ecs_cluster.this arn:aws:ecs:...:cluster/project-one-staging
terraform import module.ecs.aws_ecs_service.api arn:aws:ecs:...:service/project-one-staging/api
terraform import module.ecs.aws_ecs_task_definition.api arn:aws:ecs:...:task-definition/...
terraform import module.ecs.aws_iam_role.execution project-one-staging-task-execution
terraform import module.ecs.aws_iam_role.task project-one-staging-task

# RDS
terraform import module.rds.aws_db_instance.this project-one-staging
terraform import module.rds.aws_db_subnet_group.this project-one-staging-db
terraform import module.rds.aws_db_parameter_group.this project-one-staging-pg16

# IAM OIDC
terraform import module.iam_oidc.aws_iam_openid_connect_provider.github arn:aws:iam::<acct>:oidc-provider/token.actions.githubusercontent.com
terraform import module.iam_oidc.aws_iam_role.ecr_push project-one-gha-ecr-push
terraform import module.iam_oidc.aws_iam_role.deploy project-one-gha-deploy
terraform import module.iam_oidc.aws_iam_role.terraform_apply project-one-gha-terraform-apply
```

Criterio de salida (task 3.4): `terraform plan` post-import sin `destroy` ni
`replace` inesperados. Los cambios cosméticos (tags, descripciones) se aceptan
en el primer apply revisado. Si el plan propone reemplazar RDS o el ALB, **no
se aplica**: se corrige el HCL/import hasta que el plan sea aditivo.

## 5. CI: plan-time scan y apply

`.github/workflows/terraform.yml`:

| Job      | Cuándo                                                             | Qué hace                                                                                                                                            |
| -------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `static` | PR o push a `main` que toca `infrastructure/**`                    | `terraform fmt -check`, `init -backend=false` + `validate` de todos los roots y Checkov HCL (bloqueante)                                            |
| `plan`   | PR o push + `vars.TF_PLAN_ENABLED == 'true'`                       | OIDC → `plan`, `terraform show -json`, **Checkov `terraform_plan` sobre el plan JSON**, resumen en el run y artifact `terraform-plan-staging` (7 d) |
| `apply`  | `static` verde + push a `main` + `vars.TF_APPLY_ENABLED == 'true'` | environment `staging` (aprobación), re-plan, **Checkov `terraform_plan` del plan a aplicar** y `apply` de ese mismo binario                         |

- El scan del HCL corre siempre; el del plan (post-interpolación, con valores
  derivados) requiere AWS y por eso está detrás de `TF_PLAN_ENABLED`.
- Ambos jobs de AWS usan `environment: staging`: el `sub` OIDC del rol es
  `repo:<owner>/<repo>:environment:staging` (el trust no incluye el evento
  `pull_request`). Ojo: un job de PR que declara el environment recibe ese mismo
  `sub`, así que quien protege el rol es el environment (required reviewers de
  `staging`), no el evento. Los PRs de fork no reciben secretos del environment.
- `vars.AWS_ROLE_ARN` apunta al rol `terraform-apply` del módulo IAM.
- Fail-closed: el `apply` depende de `static` (fmt + validate + Checkov HCL),
  así que un HCL inválido o con hallazgos no llega a aplicar. El apply
  **siempre** recalcula el plan contra el state actual y lo escanea antes de
  aplicarlo: el plan del PR queda obsoleto en cuanto cambia el state, y sin ese
  scan un push directo a `main` aplicaría un plan nunca escaneado.
- El artifact `terraform-plan-staging` se sube siempre (`if: always()`), también
  cuando el scan falla: sirve para depurar. Lo que no ocurre con un hallazgo es
  el `apply`.

Activación (una vez):

```bash
gh variable set TF_PLAN_ENABLED  --body true
gh variable set TF_APPLY_ENABLED --body true
gh variable set AWS_ROLE_ARN     --body arn:aws:iam::<acct>:role/project-one-gha-terraform-apply
```

## 5b. Produccion (Stage 10, change `cd-stage10-iac-apply`)

El apply de produccion vive en `.github/workflows/deploy.yml` (job
`cd-stage10-iac-apply`, detalle en `docs/ci-cd/stage10-iac-apply.md`):

- Corre tras `cd-stage10-deploy-preconditions` (record PASS de Stage 9) con
  `environment: production` y concurrency `deploy-production`.
- Rol read-only (`vars.STAGE10_PLAN_ROLE_ARN`) para `terraform init` +
  `terraform plan -out=plan.tfplan`; `terraform show -no-color plan.tfplan`
  (evidencia) y `terraform show -json` (gate).
- Sin cambios de infra → **N/A** (exit 0), no hay apply.
- Plan con destroy/replace → **PAUSED** (exit 3): exige confirmacion explicita
  `workflow_dispatch:<actor>:<motivo>` (input `confirm_destroy`) o
  `environment:<env>:<reviewer>` (`vars.STAGE10_IAC_DESTROY_CONFIRMATION`).
- Rol de mutacion (`vars.STAGE10_APPLY_ROLE_ARN`) solo tras el gate PASS y
  solo para `terraform apply -auto-approve plan.tfplan` (nunca re-plan).
- Artifact `evidence-stage10-iac-apply-<run_id>` (90 d): `plan.tfplan`,
  `plan.json`, `plan-show.txt` y reportes.
- Directorio de produccion: `infrastructure/envs/prod` (aun no creado en el
  repo; el job falla fail-closed si falta).

## 6. Verificación y pendientes

Verificado en el repo:

- `terraform fmt -check -recursive infrastructure/` limpio.
- `terraform validate` en bootstrap, 9 módulos y `envs/staging` (AWS provider
  5.x, `init -backend=false`).
- Checkov 3.2.0 sobre `infrastructure/` con `.config/.checkov.yml`: 0 hallazgos.
  Las exenciones están justificadas en el propio fichero (revisión trimestral).

Pendiente de cuenta AWS (no verificable desde el repo):

1. Bootstrap real (bucket + tabla) y `terraform init` contra el backend remoto
   (tareas 1.4, 3.1–3.4, 5.3).
2. Import de los recursos de consola y plan post-import limpio.
3. Primer plan/apply en staging con aprobación del environment.
4. Confirmar en AWS que el service nace con circuit breaker `enable/rollback`
   (tarea 7.3) y que el WAF queda asociado al ALB (tarea 6.3).
