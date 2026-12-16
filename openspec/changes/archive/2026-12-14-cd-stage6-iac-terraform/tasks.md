# Change: cd-stage6-iac-terraform

## Tasks

### 1. Bootstrap (state backend)

- [x] 1.1 Create S3 state bucket (versioning, SSE, public-access block, bucket policy) via documented one-off bootstrap or root-level config. — `infrastructure/bootstrap/main.tf`: versioning, SSE AES256, ownership controls, public access block, policy que exige TLS y lifecycle (aborta multipart y expira versiones no actuales).
- [x] 1.2 Create DynamoDB lock table (`project-one-terraform-locks`). — Mismo root: `aws_dynamodb_table.locks` con `LockID`, on-demand, PITR y SSE.
- [x] 1.3 Wire `backend "s3"` per `docs/ci-cd/aws-deploy-architecture.md:159-170` (bucket, key, region, encrypt, dynamodb_table). — `infrastructure/envs/staging/backend.tf` (key `staging/terraform.tfstate`).
- [ ] 1.4 Verify `terraform init` succeeds against the remote backend. — Bloqueada: el bucket/tabla reales no existen (sin cuenta AWS). `terraform init -backend=false` + `validate` sí se verificaron.

### 2. Modules

- [x] 2.1 Create VPC module (subnets, route tables, IGW/NAT). — `infrastructure/modules/vpc` (+ flow logs, SG default cerrado, subredes sin IP pública automática).
- [x] 2.2 Create ALB module (+ WAF association). — `infrastructure/modules/alb`: target group sticky 1 h, idle timeout 65 s validado, listener 443 TLS1.2+, `aws_wafv2_web_acl_association` condicionada al ARN del WAF.
- [x] 2.3 Create ECS module (cluster, service, task def with `deployment_circuit_breaker { enable = true, rollback = true }`). — `infrastructure/modules/ecs`: Fargate, Container Insights, logs+secrets, `ignore_changes = [task_definition, desired_count]` para no pelear con el pipeline.
- [x] 2.4 Create RDS module (credentials via Secrets Manager ARNs, never tfvars). — `infrastructure/modules/rds`: `manage_master_user_password = true`, `force_ssl`, IAM auth, Enhanced Monitoring, Performance Insights; output `master_user_secret_arn`.
- [x] 2.5 Create ECR module (lifecycle policies). — `infrastructure/modules/ecr`: scan on push, 30 imágenes, untagged 7 días.
- [x] 2.6 Create IAM OIDC module (trust `sub`/`aud` scoping + per-job role separation: ECR-push ≠ deploy ≠ terraform-apply). — `infrastructure/modules/iam-oidc`: provider GitHub, trust limitado a refs y environment, tres roles con políticas separadas y `iam:PassRole` acotado.
- [x] 2.7 Create ACM/TLS module. — `infrastructure/modules/acm`: validación DNS opcional, emite `domain_validation_options` para dominio compartido.
- [x] 2.8 Decide directory name (`infrastructure/` vs `terraform/`) — recommend `infrastructure/` per §32.9. — Elegido `infrastructure/`; decisión en `proposal.md` §Decision record.

### 3. State reconciliation (import)

- [ ] 3.1 Run `terraform plan` and capture drift report against console-created resources. — Bloqueada: requiere cuenta AWS/state remoto. Comando y criterio documentados en `docs/ci-cd/stage-6-iac-terraform.md` §4.
- [x] 3.2 Create `terraform import` commands for every existing resource (VPC, ALB, ECS, RDS, ECR, IAM, ACM). — Runbook §4 con comandos por recurso (incluye subredes, SGs, NAT/EIP, RDS, roles).
- [x] 3.3 Forbid `apply` before import completes (document in runbook). — Regla explícita en §4: prohibido apply hasta plan post-import aditivo; si propone replace de RDS/ALB, se corrige el HCL.
- [ ] 3.4 Verify `terraform plan` shows no drift post-import. — Bloqueada por 3.1 (runtime).

### 4. Plan-time scan

- [x] 4.1 Pin scan tool: Checkov (already in `mise.toml:30`, `mise exec` parity) — blocking when installed per repo convention. — `pipx:checkov 3.2.0` ya pineado; HCL y plan se escanean con `.config/.checkov.yml`.
- [x] 4.2 Add `terraform plan` + scan step in CI (plan on PR touching `infrastructure/**`, scan fails pipeline before apply). — `.github/workflows/terraform.yml`: job `static` (fmt/validate/Checkov HCL) + `plan` (plan → `terraform show -json` → Checkov `terraform_plan`). El job `apply` depende de `static` y repite plan + scan del plan que aplica (el plan del PR queda obsoleto si cambia el state).
- [x] 4.3 Export plan as PR artifact for review. — Artifact `terraform-plan-staging` (tfplan + tfplan.json, 7 días) y resumen del plan en el run.

### 5. Apply

- [x] 5.1 Define workflow placement: plan/scan on PR, apply on merge to `main` gated by `environment: staging` approval (coordinate with C1 task 4.1). — `terraform.yml` job `apply` (`push` a main, `environment: staging`, exige `vars.TF_APPLY_ENABLED == 'true'`).
- [x] 5.2 Document environment separation (workspaces vs per-env dirs/tfvars) for Stage 10 reuse. — `docs/ci-cd/stage-6-iac-terraform.md` §2 (un directorio por entorno; workspaces descartados).
- [ ] 5.3 Verify apply succeeds end-to-end (staging). — Bloqueada: sin cuenta AWS, bucket de estado ni rol OIDC.

### 6. DNS/TLS/WAF decision

- [x] 6.1 Record decision: DNS in staging stack vs own shared stack (criteria: ACM-validation cross-stack dependency, domain ownership). — Doc §2 "DNS / TLS / WAF": zona propia → validación y certificado dentro del stack; zona compartida → el stack emite `domain_validation_options` y no crea la hosted zone.
- [x] 6.2 Document shared-domain policy (if domain shared → DNS in own stack). — Doc §2, regla explícita reutilizable en producción.
- [x] 6.3 Verify WAF is provisioned as IaC resource (not dropped). — `modules/waf` se instancia SIEMPRE en `envs/staging` y el ALB lo asocia; no depende de `domain_name`. Asociación real en AWS: pendiente de 5.3.

### 7. Delta spec & verification

- [ ] 7.1 (DEFERRED) Create `specs/infrastructure-as-code/spec.md` with ADDED requirements (modules, state, import, plan-scan, apply gating). — DEFERRED: change operates under `skip_specs: true` (operational IaC change; contract lives in docs/ci-cd/stage-6-deploy-staging-adjusted.md). Re-enable only if a spec-level capability is later required.
- [x] 7.2 Run `openspec validate cd-stage6-iac-terraform --strict` and confirm no errors. — `Change 'cd-stage6-iac-terraform' is valid`.
- [x] 7.3 Verify circuit breaker in ECS module matches `deploy.yml` setting. — `deployment_circuit_breaker { enable = true, rollback = true }` en `modules/ecs`; es el contrato que asume `deploy.yml` (update-service + force-new-deployment). Confirmación en AWS: pendiente de 5.3.
