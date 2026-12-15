# Design: cd-stage6-deployment-smoke

## ADR-1: `/ready` endpoint separate from `/health`

**Decision:** Add `GET /ready` returning 200 only if DB reachable AND migrations applied (zero pending/failed in `_prisma_migrations`); `/health` stays liveness + degraded (503 if DB unreachable).

**Rationale:** ECS healthCheck remains on `/health` to avoid false restarts during migration apply. `/ready` is consumed externally by the smoke script, not by the orchestrator. Separating liveness from readiness prevents the container from being killed while a migration is in progress.

## ADR-2: Single-pass script, not a suite

**Decision:** `scripts/ci/deployment-smoke.mjs` runs one pass (6-7 checks) and exits non-zero on any failure. It does not replace the Stage 7 Smoke Suite (journeys).

**Rationale:** Stage 6 verifies the deployment landed and is serving; Stage 7 verifies user journeys. Keeping them separate avoids coupling a fast deploy gate to a slow E2E suite.

## ADR-3: Digest equality via platformDigest

**Decision:** Re-assert digest equality using `deploy-digest-verify.mjs` logic with `EXPECTED_DIGEST` from `ecr-push` job output. Digest = `platformDigest` from `digest-manifest.json`, never `indexDigest`.

**Rationale:** ECS pulls from ECR, which receives only the platform manifest via `docker load` + `docker push`. The index digest (with attestations) does not exist in ECR. Manifest-to-manifest comparison, fail-closed.

## ADR-4: TLS threshold ≥ 7 days

**Decision:** TLS certificate must have ≥ 7 days remaining (fail-closed on any TLS error or < 7 days). Verified via `curl`/`openssl s_client` with SNI.

**Rationale:** Prevents deploying against an expiring certificate. 7 days gives enough margin for renewal automation.

## ADR-5: Canary window in-script, env-gated

**Decision:** Optional canary window (2-5 min) runs in-script, gated by `CANARY_ENABLED=true` (default off day 1). No aggregator skip authorization needed.

**Rationale:** Canary is optional and non-blocking by default. Enabling it later does not require aggregator changes.

## ADR-6: Aggregator ownership

**Decision:** C9 owns mode `stage6-testing` and the initial `stage6-testing-complete` aggregator (`needs: [deploy-staging]`, strict, no skips). C10/C11 only reference it.

The smoke runs as a step inside `deploy-staging` (it needs that job's runner, `ecr-push` digest output and AWS session), so the aggregator aggregates the job that contains it, not a separate `deployment-smoke` job. A skipped `deploy-staging` fails the aggregator by design (a deploy with no smoke must not pass the gate).

**Rationale:** Single owner prevents double-handoff. Ruleset binding (21227644) is a manual owner action, out-of-repo.

## Threat Model

| Threat                           | Mitigation                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Digest mismatch (tampered image) | Fail-closed digest equality check                                                                                 |
| Missing `/ready` endpoint        | 503 on any DB/migration error; table missing → 503                                                                |
| TLS expiry                       | Fail-closed on < 7 days remaining                                                                                 |
| Migration not applied            | `prisma migrate status` in ECS one-off task (service network, `assignPublicIp` from the service); exit ≠ 0 → fail |
| Representative request fails     | Single pass, any failure → exit non-zero                                                                          |

## Rollback Plan

- Revert the smoke script and `/ready` endpoint; `/health` remains unchanged.
- No data loss (verification gate only, no state mutation).
