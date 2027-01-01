# Proposal

## Why

Periodic access review: SOC 2 no universal cadence; ISO 27001:2022 privileged ≥6 months (secondary source). Include approvers (Stage 9), ruleset bypass, environment reviewers, OIDC roles, service accounts (inventory with owner/purpose/permissions), emergency accounts.

## What Changes

- Define access review scope (approvers, bypass, env reviewers, OIDC roles, service accounts, emergency accounts).
- Frequency defined in policy (privileged quarterly suggested, standard annually).
- Evidence dated + changes applied.

## Capabilities

### New Capabilities

- `cd-stage11-access-review`: Periodic access review (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid IAM governance tools.

## Riesgos

- Frequency not prescribed by SOC 2 (policy-defined).

## Dependencias

- `cd-stage6-runtime-activation`

## Veredicto blocking/advisory

- **BLOCKING**: access hygiene is compliance-critical.
