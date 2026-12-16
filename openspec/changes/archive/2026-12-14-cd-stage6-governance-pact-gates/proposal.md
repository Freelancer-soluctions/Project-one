# Change: cd-stage6-governance-pact-gates

## Why

Stage 6 GOVERNANCE requires `can-i-deploy` (pre-deploy) and `record-deployment` (post-smoke) as gates when there is an external consumer. The `can-i-deploy` is already wired in `deploy.yml` but not in the governance aggregator. The `record-deployment` does not exist. Both are blocking from day 1 when the precondition (Pact Broker + external consumer) is met.

## What Changes

- Verify precondition: Pact Broker + external consumer (per `ci-contract-pact-broker` spec). If unmet → no jobs, no secrets, no fail (dormant).
- If precondition met:
  - Add job `contract-can-i-deploy` in `deploy.yml` (pre-deploy, blocking, fail-closed, dry-run optional).
  - Add step `contract-publish-pacts` to publish pacts to the Broker (after consumer/provider tests).
  - Add step `contract-record-deployment` in `deploy-staging` (post-smoke, with retry and alert, no rollback).
  - Handle rollback: if circuit breaker reverts, re-register the restored version.
- Append `contract-can-i-deploy` to `stage6-governance-complete` `needs` (conditional on precondition met; G1 owns creation).
- Update `docs/ci-cd/contract-pact-broker.md` (status: activated) and `openspec/specs/ci-contract-pact-broker/spec.md`.

## Non-Goals (scope boundary)

- No implement Pact Broker or consumer (→ external prerequisite).
- No activate in PR (→ `ci-contract-pact-broker` scope, parallel track).
- No change record/ticket linkage (→ Stage 9/10).
- No attestation verification (→ G1).
- No GitHub Deployment object (→ G3).
- No changes to `ci-contract-pact` provider verification.

## Impact

- Affected specs: none (`skip_specs: true` — operational change; `ci-contract-pact-broker` already exists)
- Affected code: `.github/workflows/deploy.yml`, `docs/ci-cd/contract-pact-broker.md`
- Esfuerzo: **M** (medium)
- Bloqueante para: ninguno (G2 es independiente de G3)

## Dependencies

- `ci-contract-pact-broker` spec — precondition: Pact Broker + external consumer.
- C1 (`cd-stage6-pipeline-activation`) — workflow enabled.
- G1 (`cd-stage6-governance-attestation-verify`) — aggregator must exist.
- Stage 6 testing (smoke OK) — `record-deployment` runs after smoke.

## Risks

- Precondition may never be met (no external consumer) → change stays dormant.
- Broker unavailability → fail-closed blocks deploy (mitigate with dry-run first).
- `record-deployment` failure after successful deploy → alert + retry, no rollback.

## Decisions

- **Precondition:** All 3 must be met (external consumer + broker + publication). If any missing → no jobs, no secrets, no fail.
- **Dry-run first:** Activate `can-i-deploy` in dry-run mode (`PACT_BROKER_CAN_I_DEPLOY_DRY_RUN=true`) before blocking. Default is blocking; dry-run makes the gate advisory (exit 0). Production must never run in dry-run.
- **Rollback handling:** If circuit breaker reverts, re-register the restored version.
- **Blocking from day 1:** Yes, when precondition is met.
- **Append conditional:** `contract-can-i-deploy` is appended to `stage6-governance-complete` `needs` only when precondition is met. If precondition is unmet, no append occurs.
- **Ordering:** `contract-publish-pacts` (T5) must precede `contract-can-i-deploy` (T4).

## Blocking from day 1

- Sí (cuando precondición se cumple). `can-i-deploy` fail-closed (incompatible → blocks deploy).
- `record-deployment` runs after smoke OK (post-deploy, not blocking — advisory with alerting).
- Negative test: incompatible contract → deploy blocked.
