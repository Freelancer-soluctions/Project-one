# cd-stage10-roll-forward-hotfix Specification

## Purpose

cd-stage10-roll-forward-hotfix implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Decision rule

The cd-stage10-roll-forward-hotfix step SHALL roll-forward SHALL be used when rollback is no longer safe (CONTRACT executed or new-format data written); otherwise prefer rollback.

- Roll-forward SHALL be used when rollback is no longer safe (CONTRACT executed or new-format data written); otherwise prefer rollback.

#### Scenario: Decision rule

- WHEN rollback is safe THEN rollback is preferred.

### Requirement: Policy check

The cd-stage10-roll-forward-hotfix step SHALL a deterministic policy-check job SHALL apply the decision rule and emit PASS/FAIL (blocking from day 1).

- A deterministic policy-check job SHALL apply the decision rule and emit PASS/FAIL (blocking from day 1).

#### Scenario: Policy check

- WHEN the rule is violated THEN the policy-check fails.

### Requirement: Hotfix path

The cd-stage10-roll-forward-hotfix step SHALL hotfix-forward SHALL pass the reduced Stage 9 checklist (cd-stage9-acceptance-verification hotfix route).

- Hotfix-forward SHALL pass the reduced Stage 9 checklist (cd-stage9-acceptance-verification hotfix route).

#### Scenario: Hotfix path

- WHEN hotfix checklist is incomplete THEN the job fails.
