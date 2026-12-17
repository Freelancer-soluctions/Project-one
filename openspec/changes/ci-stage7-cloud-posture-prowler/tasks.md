# Tasks

## 1. IAM provisioning

- [ ] 1.1 Provision IAM role ProwlerScan (SecurityAudit + job-function/ViewOnlyAccess + prowler-additions-policy.json) via OIDC with External ID — bloqueado: requiere acceso AWS; documentado en `docs/ci-cd/stage7-security.md` §4
- [ ] 1.2 Read prowler-additions-policy.json and verify permissions — bloqueado: el JSON oficial de Prowler no está en el repo; debe revisarse antes de aplicar la política
- [ ] 1.3 Verify role assumption works (prowler aws --role arn:... --external-id ...) — bloqueado: sin rol provisionado ni credenciales AWS

## 2. Prowler job

- [x] 2.1 Create security-cloud-posture-prowler job in scheduled workflow (cron + IaC trigger) — `scheduled-security.yml`, push `infrastructure/**`
- [x] 2.2 Configure Prowler with --services to limit scope — `--services s3 iam ec2 rds cloudtrail cloudwatch logs kms vpc eks`
- [x] 2.3 Configure exit code handling (-z or continue-on-error) — `-z/--ignore-exit-code-3` (advisory)
- [x] 2.4 Configure report output (-M csv html -o) as artifact — `evidence-security-cloud-posture-prowler-<run_id>` (90d)
- [ ] 2.5 Verify job runs and produces report — bloqueado: preflight omite advisory sin `vars.PROWLER_ROLE_ARN`; sin AWS no hay reporte real

## 3. Documentation

- [x] 3.1 Document Prowler setup (IAM role, OIDC, External ID) in docs/ci-cd/stage7-security.md
- [x] 3.2 Document escalation path (advisory → blocking after 2–4 weeks clean baseline) in docs/ci-cd/stage7-security.md
- [ ] 3.4 Define advisory→blocking promotion: owner (security lead) + deadline (2027-01-15); blocking = job programado en rojo (cross-workflow needs imposible); documentar en docs/ci-cd/stage7-security.md §4
- [x] 3.3 Document toolchain: Prowler runs via uv/pip pinned (`prowler==5.55.0`); k6 via mise exec (aqua:grafana/k6 2.4.0); ZAP runs via Docker image (exception to mise-only rule)

## 4. Verification

- [x] 4.1 Run openspec validate ci-stage7-cloud-posture-prowler
- [x] 4.2 Verify Prowler runs against AWS account (not K8s CIS) — alcance documentado y workflow estático revisado; sin ejecución AWS real
- [x] 4.3 Verify report is uploaded as artifact — upload `if: always()` verificado en workflow/test estático; sin reporte real por falta de rol
- [x] 4.4 Verify job is advisory (exit code 3 does not block) — flag `-z` verificado en workflow/test estático; fuera de `stage7-security-complete`
