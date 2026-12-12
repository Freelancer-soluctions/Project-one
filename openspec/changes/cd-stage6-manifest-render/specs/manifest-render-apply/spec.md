# Spec: manifest-render-apply (delta)

## ADDED Requirements

### Requirement: Attestation gate before apply

The deployment pipeline SHALL verify the artifact attestation (`gh attestation verify`) before any manifest apply or task-definition registration. If attestation verification fails, the pipeline SHALL fail closed and not proceed to apply.

#### Scenario: Attestation verified

- **WHEN** `gh attestation verify` succeeds for the digest to be deployed
- **THEN** the pipeline proceeds to manifest render and apply

#### Scenario: Attestation fails

- **WHEN** `gh attestation verify` fails (unverified or mismatched digest)
- **THEN** the pipeline fails closed and no apply occurs

### Requirement: Rollback on failure (option A — push)

When using the push strategy (Helm), the pipeline SHALL use `--rollback-on-failure` (Helm 4) or `--atomic` (Helm 3, deprecated) to automatically roll back on deployment failure. The `--atomic` flag SHALL NOT be used with `helm install` in Helm 4 (removed).

#### Scenario: Deploy succeeds

- **WHEN** `helm upgrade --install --wait --rollback-on-failure` completes successfully
- **THEN** the deployment is promoted

#### Scenario: Deploy fails

- **WHEN** `helm upgrade --install --wait --rollback-on-failure` fails (pods not Ready within timeout)
- **THEN** Helm automatically rolls back to the previous revision

### Requirement: Gate before config-repo commit (option B — pull/GitOps)

When using the pull strategy (GitOps), the pipeline SHALL verify the attestation (`gh attestation verify`) BEFORE committing the digest to the config repository. The Policy Controller (Kyverno/OPA) SHALL act as in-cluster backup.

#### Scenario: Attestation verified before commit

- **WHEN** attestation verification succeeds
- **THEN** the pipeline commits the digest to the config repo and ArgoCD reconciles

#### Scenario: Attestation fails before commit

- **WHEN** attestation verification fails
- **THEN** the pipeline does not commit to the config repo and fails closed
