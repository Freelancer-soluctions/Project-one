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

## 3. Aggregators

- [ ] 3.1 Register security-cloud-posture-prowler in stage7-security-complete with skip authorization
- [ ] 3.2 Verify aggregator handles skip when Prowler is not triggered

## 4. Documentation

- [ ] 4.1 Document Prowler setup (IAM role, OIDC, External ID) in docs/ci-cd/
- [ ] 4.2 Document escalation path (advisory → blocking after 2-4 weeks clean baseline)

## 5. Verification

- [ ] 5.1 Run openspec validate ci-stage7-cloud-posture-prowler
- [ ] 5.2 Verify Prowler runs against AWS account (not K8s CIS)
- [ ] 5.3 Verify report is uploaded as artifact
- [ ] 5.4 Verify job is advisory (exit code 3 does not block)
