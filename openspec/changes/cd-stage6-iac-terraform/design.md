# Design: cd-stage6-iac-terraform

## ADR-1: Terraform over CDK/Pulumi

**Decision:** Use Terraform (per decision D9, already referenced in `docs/ci-cd/aws-deploy-architecture.md:151`).

**Rationale:** The repo already documents a Terraform backend reference (`project-one-terraform-state` + `project-one-terraform-locks`, `encrypt = true`). Terraform is the industry standard for AWS IaC with the largest module ecosystem. CDK/Pulumi would require TypeScript-specific tooling not present in the repo.

## ADR-2: State backend bootstrap

**Decision:** Create S3 bucket + DynamoDB table via documented one-off bootstrap (AWS CLI) before first `terraform init`.

**Rationale:** Chicken-and-egg: state backend must exist before Terraform can use it. Documented in `aws-deploy-architecture.md:159-167`.

## ADR-3: Import strategy for existing manual infra

**Decision:** Run `terraform import` for every console-created resource before any `apply`. Forbid `apply` until `plan` shows zero drift.

**Rationale:** First `apply` against manually-provisioned infra (including RDS) risks destructive diffs. §32.3 #9 and §32.6 explicitly warn about this. Import plan must be reviewed before apply.

## ADR-4: Scan tool selection

**Decision:** Pin Checkov (already in `mise.toml:30`, `mise exec` parity) as the blocking scan tool. tfsec → Trivy succession noted but Checkov is the repo standard.

**Rationale:** Repo convention (per `pending.txt:212`): tools fail-open only when not installed, block when installed. Checkov is installed and pinned. Blocking semantics: fail the pipeline before apply.

## ADR-5: Workflow placement

**Decision:** Plan/scan on PR touching `infrastructure/**`; apply on merge to `main` gated by `environment: staging` approval (coordinate with C1 task 4.1 reviewers).

**Rationale:** Aligns with Stage 6 sequence: SECURITY (IaC plan scan) → GOVERNANCE → DEPLOY. Apply is a deploy-time action, gated by environment protection.

## ADR-6: Environment separation

**Decision:** Per-env directories with `tfvars` (not Terraform workspaces) for clarity and isolation.

**Rationale:** Workspaces share the same code but separate state; per-env dirs allow different module versions per environment. Production (Stage 10) will reuse the same modules.

## ADR-7: DNS/TLS/WAF scope

**Decision:** TLS + WAF in staging stack. DNS in own stack if domain is shared between environments.

**Rationale:** Rev 20 box: "Incluye TLS + WAF como recursos de IaC" (unconditional). DNS conditional: "si el dominio es compartido entre entornos, sacarlo a un stack propio". ACM cert validation (Route53 records) creates cross-stack output dependency if DNS moves.

## ADR-8: ECS circuit breaker re-assertion

**Decision:** Terraform ECS module must set `deployment_circuit_breaker { enable = true, rollback = true }`.

**Rationale:** `stage-6-deploy-staging-adjusted.md:117-118` assigns this to C5. Without it, Terraform-managed service would omit/drift from the circuit breaker that `deploy.yml` applies.

## ADR-9: Secrets handling

**Decision:** RDS credentials via Secrets Manager ARNs (never tfvars). State bucket encrypted (SSE-KMS). No secrets in git.

**Rationale:** §32.6 anti-pattern: "Secrets en tfvars o state → comprometidos si state es accesible". App already consumes `STAGING_*_SECRET_ARN`s.

## Threat Model (STRIDE)

| Threat                                    | Mitigation                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| Spoofing (OIDC identity theft)            | Trust policy `sub` scoped to `repo:owner/repo:ref:refs/heads/main`, `aud=sts.amazonaws.com` |
| Tampering (state file)                    | S3 versioning + DynamoDB locking + SSE-KMS                                                  |
| Repudiation (who changed infra)           | CloudTrail + git commit SHA in tags                                                         |
| Information disclosure (secrets in state) | Secrets Manager ARNs only, no plaintext in tfvars/state                                     |
| Denial of service (runaway apply)         | Environment approval gate + `terraform plan` review                                         |
| Elevation of privilege (IAM)              | Per-job role separation (ECR-push ≠ deploy ≠ terraform-apply)                               |

## Rollback Plan

- `terraform plan -destroy` to preview teardown.
- State file versioned in S3 (restore previous version).
- Manual console fallback documented in `aws-deploy-architecture.md`.
