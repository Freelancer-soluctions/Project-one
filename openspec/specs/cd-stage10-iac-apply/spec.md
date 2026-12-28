# cd-stage10-iac-apply Specification

## Purpose

cd-stage10-iac-apply implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Change detection

The cd-stage10-iac-apply step SHALL the iac job SHALL detect infra changes via terraform plan; if none, register N/A (exit 0).

- The iac job SHALL detect infra changes via terraform plan; if none, register N/A (exit 0).

#### Scenario: Change detection

- WHEN no infra change THEN N/A is recorded and no apply runs.

### Requirement: Saved plan

The cd-stage10-iac-apply step SHALL the job SHALL run terraform plan -out=plan.tfplan and terraform show plan.tfplan (evidence) before apply.

- The job SHALL run terraform plan -out=plan.tfplan and terraform show plan.tfplan (evidence) before apply.

#### Scenario: Saved plan

- WHEN plan fails THEN the job fails (fail-closed).

### Requirement: Apply saved plan only

The cd-stage10-iac-apply step SHALL apply SHALL consume exclusively the saved plan.tfplan; never re-plan in apply.

- apply SHALL consume exclusively the saved plan.tfplan; never re-plan in apply.

#### Scenario: Apply saved plan only

- WHEN apply runs without a saved plan THEN the job fails (fail-closed).

### Requirement: Destroy/replace gate

The cd-stage10-iac-apply step SHALL if the plan contains destroy or replace, the job SHALL stop and require explicit confirmation (workflow_dispatch/environment).

- If the plan contains destroy or replace, the job SHALL stop and require explicit confirmation (workflow_dispatch/environment).

#### Scenario: Destroy/replace gate

- WHEN destroy/replace is present THEN apply is blocked until explicit confirmation.

### Requirement: Creds separation

The cd-stage10-iac-apply step SHALL plan SHALL use the read-only role; apply SHALL use the mutation role assumed after the Stage 9 gate.

- Plan SHALL use the read-only role; apply SHALL use the mutation role assumed after the Stage 9 gate.

#### Scenario: Creds separation

- WHEN the apply role is assumed without the Stage 9 gate THEN the job fails (fail-closed).
