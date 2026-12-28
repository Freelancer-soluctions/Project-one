# ci-stage7-aws-approval-guard Specification

## Purpose

TBD - created by archiving change ci-stage7-aws-approval-guard. Update Purpose after archive.

## Requirements

### Requirement: AWS pentest approval precondition for DAST active and burst

DAST active scan and the rate-limit burst MUST NOT execute against staging until a written AWS Support confirmation or a Simulated Events form (filed >=2 weeks in advance) is recorded in vars.AWS_PENTEST_APPROVAL_REF. EKS is NOT in AWS self-service permitted-services list; request flooding of login/API is prohibited by AWS.

#### Scenario: Missing approval blocks execution

- WHEN vars.AWS_PENTEST_APPROVAL_REF is empty
- THEN the DAST active and burst jobs are skipped (fail-closed) and stage7-security is tinted.

#### Scenario: Approval present enables execution

- WHEN vars.AWS_PENTEST_APPROVAL_REF is set
- THEN DAST active and burst jobs run normally.

### Requirement: Precondition documented in the stage box

The Stage 7 SECURITY box (section 67.1) MUST contain the AWS precondition line and the rate-limit claim row in section 67.3 MUST cite the AWS pen-test policy.

#### Scenario: Doc contains precondition

- WHEN the doc is reviewed
- THEN section 67.1 contains the Precondicion AWS block and section 66.2 contains the DAST+AWS rule.
