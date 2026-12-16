# Change: cd-stage6-governance-pact-gates

## Tasks

### 1. Precondition verification

- [ ] G2-T1 Verify precondition (external consumer + Broker + publication) and document Go/No-Go decision in the change.
- [ ] G2-T2 If precondition unmet: document deferral and close change as dormant (no jobs, no secrets, no fail).

### 2. Secrets & broker (if precondition met)

- [ ] G2-T3 Add secrets `PACT_BROKER_BASE_URL`, `PACT_BROKER_TOKEN` (or USER/PASSWORD) to environments `staging`/`production`; document in `docs/ci-cd/secrets-management.md`.
- [ ] G2-T4 Implement step `contract-publish-pacts` to publish pacts to the Broker (after consumer/provider tests).
- [ ] G2-T5 Implement job `contract-can-i-deploy` in `deploy.yml` (pre-deploy, blocking, fail-closed, dry-run optional via `PACT_BROKER_CAN_I_DEPLOY_DRY_RUN=true`). Default is blocking; dry-run makes the gate advisory (exit 0). Production must never run in dry-run.
- [ ] G2-T6 Pin `npx pact-broker` to a specific version (not `latest`).

### 3. Post-deploy registration

- [ ] G2-T7 Implement step `contract-record-deployment` post-smoke (staging and prod), with retry and alert (no rollback, advisory).
- [ ] G2-T8 Handle rollback: if circuit breaker reverts, re-register the restored version.

### 4. Aggregator wiring (conditional)

- [ ] G2-T9 Append `contract-can-i-deploy` to `stage6-governance-complete` `needs` (G1 owns creation; G2 only appends) — **only when precondition is met**. If precondition is unmet, no append occurs.

### 5. Evidence & docs

- [ ] G2-T10 Add evidence artifact `evidence-contract-can-i-deploy-<run_id>` with `if: always()`, attached to the `contract-can-i-deploy` job (not the aggregator).
- [ ] G2-T11 Update `docs/ci-cd/contract-pact-broker.md` (status: activated) and `openspec/specs/ci-contract-pact-broker/spec.md`.

### 6. Verificación

- [ ] G2-T12 Run `openspec validate cd-stage6-governance-pact-gates --strict` and confirm no errors.
- [ ] G2-T13 Validate in dry-run mode before enabling blocking.
- [ ] G2-T14 Verify `can-i-deploy` blocks on incompatible contract (negative test).
