# Design: cd-stage6-governance-pact-gates

## ADR-1: Precondition-gated activation

**Decision:** All 3 preconditions must be met (external consumer + Pact Broker + publication). If any missing → no jobs, no secrets, no fail (dormant). If met → activate gates.

**Rationale:** Pact gates only apply when there is an external consumer. Activating without a consumer would create false failures and noise.

## ADR-2: Dry-run first

**Decision:** Activate `can-i-deploy` in dry-run mode (`PACT_BROKER_CAN_I_DEPLOY_DRY_RUN=true`) before blocking. Default is blocking; dry-run makes the gate advisory (exit 0). Production must never run in dry-run.

**Rationale:** Dry-run validates the pipeline without blocking. Once validated, switch to blocking. Production must always be blocking.

## ADR-3: Append conditional to aggregator

**Decision:** `contract-can-i-deploy` is appended to `stage6-governance-complete` `needs` only when precondition is met. If unmet, no append occurs.

**Rationale:** G1 owns the aggregator; G2 only appends. Conditional append avoids wiring a job that will never run.

## ADR-4: Ordering (publish before can-i-deploy)

**Decision:** `contract-publish-pacts` (T5) must precede `contract-can-i-deploy` (T4). Publish pacts first, then verify compatibility.

**Rationale:** `can-i-deploy` checks the published contract against the broker. Publishing must happen first.

## ADR-5: Rollback handling

**Decision:** If circuit breaker reverts, re-register the restored version via `record-deployment`.

**Rationale:** After a rollback, the broker must reflect the actually-deployed version, not the reverted one.

## Threat Model

| Threat                                  | Mitigation                                              |
| --------------------------------------- | ------------------------------------------------------- |
| Broker unavailability                   | Fail-closed blocks deploy (mitigate with dry-run first) |
| `record-deployment` failure post-deploy | Alert + retry, no rollback (advisory)                   |
| Incompatible contract                   | `can-i-deploy` blocks deploy (fail-closed)              |

## Rollback Plan

- Disable the Pact jobs (set precondition unmet); revert to no-gate state.
- No data loss (broker records are immutable audit trail).
