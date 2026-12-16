# Change: cd-stage6-iac-terraform

## Why

Stage 6 requires "Infrastructure provisioning IaC (Terraform/CDK/Pulumi)" with order "plan-time scan (SECURITY) → apply", including DNS + TLS + WAF as IaC resources. Today no IaC exists in the repo (decision D9: "consola primero"); infrastructure is provisioned manually, without reproducibility or DR.

## What Changes

- Create Terraform modules for: VPC, ALB (+ WAF association), ECS cluster/service (with `deployment_circuit_breaker { enable = true, rollback = true }`), RDS (credentials via Secrets Manager, never tfvars), ECR, IAM OIDC (trust `sub`/`aud` scoping + per-job role separation), ACM/TLS.
- Remote state in S3 (versioning, SSE, public-access block) + DynamoDB (locking).
- Bootstrap task: create S3 bucket + DynamoDB table before first `init` (chicken-and-egg).
- Import/migration strategy: `terraform import` plan for every console-created resource + drift report; forbid `apply` before import completes.
- Plan-time scan: pin ONE tool (recommend Checkov — already in `mise.toml:30`, `mise exec` parity); blocking when installed per repo convention. Plan as PR artifact. Scan fails pipeline before apply.
- Apply: workflow placement (plan/scan on PR touching `infrastructure/**`, apply on merge to `main` gated by `environment: staging` approval). Coordinate with C1 task 4.1 reviewers.
- DNS/TLS/WAF decision: record criteria including ACM-validation cross-stack dependency; document shared-domain policy (DNS → own stack if shared).
- Environment separation (workspaces vs per-env dirs/tfvars) recorded for reuse in Stage 10.
- Circuit breaker re-assertion in ECS module (per `stage-6-deploy-staging-adjusted.md:117-118`).

## Non-Goals (scope boundary)

- App secrets creation → C7 `cd-stage6-secrets-config`.
- Unleash OSS hosting → C4 `cd-stage6-feature-flags-init` (conditional).
- K8s/EKS → C6 `cd-stage6-manifest-render`.
- Production stack → Stage 10 (deferred).
- Drift-detection cron → Stage 10.
- Infracost → future.

## Impact

- Affected specs: none (`skip_specs: true` — operational IaC change; contract lives in docs/ci-cd/stage-6-deploy-staging-adjusted.md). The earlier "new capability" claim is retracted: this change does not add a spec-level capability.
- Affected code: new directory `infrastructure/` (or `terraform/`)
- Esfuerzo: **L** (large)
- Bloqueante para: reproducibilidad y plan-time scan de Stage 6

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + environments configured.
- AWS hitos 5.x/6.x (account, VPC, ALB, ECS, RDS, ECR, OIDC role) — outside repo.
- Existing manual infra (D9) must be importable.
- Route53 hosted zone/domain ownership for DNS decision.

## Risks

- First `apply` against manually-provisioned infra including RDS could destroy/recreate resources (H1).
- Secrets in tfvars/state could expose credentials (H2).
- WAF scope could be silently dropped if conflated with DNS decision (H3).

## Decisions (2026-12-11)

Decisiones tomadas al implementar; detalle operativo en
`docs/ci-cd/stage-6-iac-terraform.md`.

| Decisión                     | Elegido                                                                                                          | Alternativa descartada y por qué                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directorio (2.8)             | `infrastructure/`                                                                                                | `terraform/` a secas no distingue módulos de stacks y choca con la convención de `docs/`; §32.9 recomienda `infrastructure/`.                                        |
| Separación de entornos (5.2) | un directorio por entorno (`envs/<env>`)                                                                         | workspaces comparten backend/key base y un `workspace select` olvidado aplica al entorno equivocado; state y plan independientes son más auditables.                 |
| State                        | S3 + DynamoDB creado por `infrastructure/bootstrap` (estado local, one-off)                                      | backend local no es reproducible ni compartible; un backend remoto sin bootstrap es un huevo y gallina.                                                              |
| Credenciales RDS (H2)        | `manage_master_user_password = true`                                                                             | password en tfvars/state expuesto; AWS genera y rota el secreto, el stack solo publica el ARN.                                                                       |
| DNS/TLS/WAF (6.1/6.2)        | WAF SIEMPRE IaC y asociado al ALB; ACM solo con `domain_name`; DNS propio solo si `route53_zone_id != null`      | condicionar WAF al dominio lo eliminaba en silencio (H3). Con dominio compartido el stack emite `domain_validation_options` y el stack DNS dueño crea los registros. |
| Scan (4.1)                   | Checkov 3.2.0 ya pineado en `mise.toml`, HCL en cada PR + `terraform_plan` sobre el plan JSON                    | `tfsec`/`tflint` añadirían otra toolchain y otra política de excepciones.                                                                                            |
| Apply (5.1)                  | workflow propio `terraform.yml`, PR → plan, push a `main` → apply con environment `staging` y `TF_APPLY_ENABLED` | aplicar desde el deploy de la app mezcla ciclos de vida (infra vs release) y no permite revisar el plan.                                                             |

Desviaciones:

- El job `plan` requiere `vars.TF_PLAN_ENABLED = true` y el `apply`
  `vars.TF_APPLY_ENABLED = true`: hasta que existan bucket de estado y rol OIDC,
  el stack solo se valida estáticamente. Es fail-closed deliberado.
- `terraform.tfstate` del bootstrap queda local (ignorado por git) y debe
  custodiarse; migrarlo a su propio backend es un follow-up explícito.

## Blocking from day 1

- `terraform plan` must exit 0 (no errors) in CI.
- `terraform validate` must pass.
- Policy check (Checkov: HCL in `static`, plan JSON in `plan` and in `apply`) must pass before apply.
- Negative test: invalid Terraform → plan fails, apply blocked.
