# Spec: manifest-render-apply (delta)

## ADDED Requirements

### Requirement: Deterministic, fail-closed manifest render

The deployment pipeline SHALL render the ECS task definition from the versioned
template `deploy/ecs/task-definition.staging.template.json`. The render SHALL be
deterministic (same inputs produce the same bytes). The render SHALL fail closed
when a declared variable has no value, when a placeholder stays in the output,
or when the container image is not referenced by digest
(`repo@sha256:<64 hex>`). The template SHALL NOT contain secret values; secrets
SHALL be referenced only as Secrets Manager ARNs in `secrets[].valueFrom`.

#### Scenario: Same inputs render the same manifest

- **WHEN** the same template and the same variables are rendered twice
- **THEN** both outputs are byte-identical

#### Scenario: Missing variable stops the deploy

- **WHEN** the render runs without the value for a variable that the template declares
- **THEN** the render exits non-zero, names the missing variable, and no task definition is registered

#### Scenario: Tag instead of digest is rejected

- **WHEN** the image reference is a mutable tag such as `repo:latest` or `repo:<sha>`
- **THEN** the render exits non-zero and no task definition is registered

#### Scenario: No secret values in the manifest

- **WHEN** the rendered manifest contains a database URL value or any credential value
- **THEN** the change is rejected in review, because secrets travel only as `valueFrom` ARNs

### Requirement: Attestation gate before apply

The deployment pipeline SHALL verify the artifact attestation (`gh attestation verify`) before any manifest apply or task-definition registration. If attestation verification fails, the pipeline SHALL fail closed and not proceed to apply.

#### Scenario: Attestation verified

- **WHEN** `gh attestation verify` succeeds for the digest to be deployed
- **THEN** the pipeline proceeds to manifest render and apply

#### Scenario: Attestation fails

- **WHEN** `gh attestation verify` fails (unverified or mismatched digest)
- **THEN** the pipeline fails closed and no apply occurs

### Requirement: Automatic rollback on failed deployment

The ECS service update SHALL set the deployment circuit breaker to
`enable=true,rollback=true`, so a failed deployment returns the service to the
previous task-definition revision without manual action.

#### Scenario: Deploy succeeds

- **WHEN** the new task-definition revision reaches a steady state
- **THEN** the deployment is promoted

#### Scenario: Deploy fails

- **WHEN** the new revision does not become healthy and the circuit breaker fires
- **THEN** ECS rolls the service back to the previous revision

## Deferred (not implemented in this change)

The platform decision of 2026-12-11 (see `proposal.md` §Decisions) chose ECS
Fargate with a push from the pipeline. The Kubernetes branches are documented
only, and their tasks in `tasks.md` are blocked:

- **K8s push (Helm):** `helm upgrade --install --wait --rollback-on-failure`
  (Helm 4; `--atomic` is deprecated in `upgrade` and removed in `install`).
- **K8s pull (GitOps):** attestation check before the digest commit to the
  config repo, plus Kyverno/OPA Policy Controller as in-cluster backup.

If the platform moves to Kubernetes, a new change SHALL add those requirements
and their scenarios.
