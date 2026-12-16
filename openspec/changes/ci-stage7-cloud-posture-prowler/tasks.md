# Tasks

## 1. IAM provisioning

- [ ] 1.1 Provision IAM role ProwlerScan (SecurityAudit + job-function/ViewOnlyAccess + prowler-additions-policy.json) via OIDC with External ID
- [ ] 1.2 Read prowler-additions-policy.json and verify permissions
- [ ] 1.3 Verify role assumption works (prowler aws --role arn:... --external-id ...)

## 2. Prowler job

- [ ] 2.1 Create security-cloud-posture-prowler job in scheduled workflow (cron + IaC trigger)
- [ ] 2.2 Configure Prowler with --services to limit scope
- [ ] 2.3 Configure exit code handling (-z or continue-on-error)
- [ ] 2.4 Configure report output (-M csv,html -o) as artifact
- [ ] 2.5 Verify job runs and produces report

## 3. Documentation

- [ ] 3.1 Document Prowler setup (IAM role, OIDC, External ID) in docs/ci-cd/
- [ ] 3.2 Document escalation path (advisory → blocking after 2-4 weeks clean baseline)
- [ ] 3.3 Document toolchain: Prowler runs via mise exec or pip install; k6 via mise exec or npm. ZAP runs via Docker image (exception to mise-only rule).

## 4. Verification

- [ ] 4.1 Run openspec validate ci-stage7-cloud-posture-prowler
- [ ] 4.2 Verify Prowler runs against AWS account (not K8s CIS)
- [ ] 4.3 Verify report is uploaded as artifact
- [ ] 4.4 Verify job is advisory (exit code 3 does not block)
