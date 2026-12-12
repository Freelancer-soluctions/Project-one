# Infrastructure as Code (Terraform)

> Change: `openspec/changes/cd-stage6-iac-terraform/`.
> Contrato, decisiones y runbook operativo: `docs/ci-cd/stage-6-iac-terraform.md`.

## Layout

```text
infrastructure/
├── bootstrap/            # one-off: bucket S3 de estado + tabla DynamoDB de locks
├── modules/
│   ├── vpc/              # VPC, subredes pública/app/data, NAT, rutas
│   ├── security-groups/  # sg-alb / sg-ecs-tasks / sg-rds
│   ├── ecr/              # repo del server + lifecycle + scan on push
│   ├── alb/              # ALB + target group sticky + listeners + WAF association
│   ├── waf/              # WAFv2 regional (managed rules + rate limit + logs)
│   ├── ecs/              # cluster + task definition + service (circuit breaker ON)
│   ├── rds/              # PostgreSQL, password gestionada por Secrets Manager
│   ├── iam-oidc/         # roles ECR-push / deploy / terraform-apply
│   └── acm/              # certificado + validación DNS opcional
└── envs/
    └── staging/          # stack de staging (prod = Stage 10)
```

## Orden de uso

1. **Bootstrap** (una sola vez, estado local): crea el bucket de estado y la
   tabla de locks. Ver `bootstrap/README.md`.
2. **Import** de lo creado por consola: `docs/ci-cd/stage-6-iac-terraform.md` §4.
   No se ejecuta `apply` hasta que el plan post-import esté limpio.
3. **Plan/apply** vía `.github/workflows/terraform.yml` (PR → plan + scan;
   merge a `main` → apply con aprobación del environment `staging`).

Comandos locales (Terraform está pineado en `mise.toml`):

```bash
mise exec -- terraform fmt -check -recursive infrastructure/
cd infrastructure/envs/staging
mise exec -- terraform init
mise exec -- terraform validate
mise exec -- terraform plan
```
