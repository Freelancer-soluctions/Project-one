# Spec - cd-stage9-approval-workflow-dispatch

## ADDED Requirements

### Requirement: Stage 9 approval gate via workflow_dispatch for private+Free repos

When the repo is private on Free plan (environments/required reviewers unavailable), the approval gate MUST be implemented as a workflow_dispatch job with a registered approver allowlist (vars), leaving the original environment: production as a commented # line.

#### Scenario: No environment configured -> workflow_dispatch gate

- WHEN no GitHub environment is defined
- THEN the approval gate runs via workflow_dispatch with approver validation.
