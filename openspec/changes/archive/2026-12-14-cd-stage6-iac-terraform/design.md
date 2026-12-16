# Design: cd-stage6-iac-terraform

## ADR-1: Terraform as IaC tool

**Decision:** Use Terraform for infrastructure provisioning (VPC, ECR, OIDC, ECS cluster, ALB, RDS).

**Rationale:** Terraform is the industry standard for IaC. Remote state with locking (S3 + DynamoDB). Modules for reusability.

## ADR-2: Plan-time scan (Checkov)

**Decision:** `terraform plan -out=plan.bin` → `terraform show -json` → Checkov scan → `terraform apply` of the SAME plan. Blocking, fail-closed.

**Rationale:** Without `-out`, there is no guarantee the apply does what was scanned. Checkov scans the plan JSON, not just source.

## ADR-3: Remote state with locking

**Decision:** State in S3 with DynamoDB locking. Bootstrap state kept local (ignored by git) with explicit follow-up to migrate to own backend.

**Rationale:** Remote state prevents race conditions between pipelines. Bootstrap state is a one-time operation.

## ADR-4: Circuit breaker re-assertion in ECS module

**Decision:** ECS module includes circuit breaker re-assertion (per `stage-6-deploy-staging-adjusted.md:117-118`).

**Rationale:** Circuit breaker prevents runaway deployments. Re-assertion ensures it is not accidentally disabled.

## ADR-5: skip_specs (operational change)

**Decision:** `skip_specs: true` — IaC provisioning is an infrastructure change, not a behavioral spec change. Contract lives in docs.

**Rationale:** No spec-level capability is added or modified. The operational contract is documented in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.

## Threat Model

| Threat               | Mitigation                                           |
| -------------------- | ---------------------------------------------------- |
| Plan/apply mismatch  | `-out=plan.bin` ensures apply uses scanned plan      |
| Checkov scan skipped | Blocking gate; fail-closed                           |
| State corruption     | Remote state with locking; bootstrap state custodied |
| Secret in plan       | Run in secure CI; document exposure risk             |

## Rollback Plan

- `terraform destroy` for ephemeral resources; production resources require manual review.
- State migration follow-up: move bootstrap state to own backend.
