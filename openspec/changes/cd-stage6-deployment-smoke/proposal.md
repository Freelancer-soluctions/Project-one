# Change: cd-stage6-deployment-smoke

## Why

Stage 6 (Deploy Staging) requires a Deployment Smoke Test that verifies the deployment externally (via DNS/TLS/WAF) in a single pass: `/health` and `/ready` respond, the deployed digest equals the digest verified by the GOVERNANCE gate, DB connection is OK and migrations are applied (`migrate status`). Today the repo has a remote smoke suite (`tests/smoke/*`) that is broader (journeys, closer to Stage 7) and a health-check polling step that does not verify readiness, digest equality, or migrate status. There is no `/ready` endpoint. Without this change, Stage 6 cannot verify that the deployment actually landed and is serving correctly.

## What Changes

- Add `GET /ready` endpoint in `apps/server/src/app.ts`: returns 200 only if DB is reachable AND migrations are applied (zero pending/failed in `_prisma_migrations`); 503 otherwise. `/health` remains liveness + degraded (503 if DB unreachable). Do not break existing consumers.
- Create `scripts/ci/deployment-smoke.mjs` (+ `deployment-smoke.test.mjs`) following the repo pattern: testable logic in a module, workflow only invokes the CLI with JSON input. The script runs **a single pass** (not a suite) and verifies:
  1. `GET /health` → 200 (liveness + DB reachable).
  2. `GET /ready` → 200 (readiness + migrations applied). Raw query: `SELECT COUNT(*) FROM "_prisma_migrations" WHERE "finished_at" IS NULL`; 1000 ms timeout; any error → 503; response body limited to `{ status, timestamp }` (no DB details). Table missing → 503.
  3. Digest equality: re-assert using `deploy-digest-verify.mjs` logic (fail-closed). Pass `EXPECTED_DIGEST` from `ecr-push` job output. Digest = `platformDigest` from `digest-manifest.json`, never `indexDigest`.
  4. `prisma migrate status` in an ECS one-off task (same pattern as C3: service network, `assignPublicIp` taken from the service) — exit ≠ 0 → fail. Requires task-def with migrations shipped, `DATABASE_URL` via Secrets Manager, `ecs:RunTask`/`DescribeTasks`/`StopTask` + scoped `iam:PassRole`.
  5. TLS certificate validity: `curl`/`openssl s_client` over the public domain → cert not expired and ≥ 7 days remaining (SNI verified). Fail-closed on any TLS error.
  6. One representative read request → 200 (endpoint: `/version` if build metadata present, else a documented public read; auth mode: none for public reads).
  7. Optional canary window (2–5 min): in-script, env-gated (`CANARY_ENABLED=true`, default off day 1). Sample error-rate (ALB 5XX + smoke failure rate) against configurable threshold. No aggregator skip authorization needed.
- Wire into `deploy-staging` (and optionally `deploy-production`) **after** the existing health check, replacing/absorbing ad-hoc steps at `deploy.yml:694-716`. Keep `npm run test:smoke` (Stage 7 app-level smoke) separate. Comments must state this is **not** the Smoke Suite of Stage 7.
- Add `STAGING_URL` to GitHub Environment `staging` (must be the external path: domain + TLS + WAF, not ALB DNS direct).
- Register mode `stage6-testing` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized) + extend `stage-aggregator-verdict.test.mjs`.
- Create aggregator `stage6-testing-complete` (strict, no skips authorized): `if: always()`, `needs: [deploy-staging]` (the smoke is a step of that job), mode `stage6-testing`. Bind to ruleset 21227644 as required check (manual owner action).
- Document the Stage 6 vs Stage 7 boundary in `docs/ci-cd/stage-6-deploy-staging-adjusted.md` and `docs/ci-cd/ci-cd-pipeline-empresarial.md`.

## Non-Goals (scope boundary)

- User journeys / functional E2E (→ Stage 7 TESTING: Smoke Suite critical journeys).
- BOLA/DAST/API security (→ Stage 7 SECURITY).
- Canary/blue-green real traffic shifting (→ Stage 10).
- Contract migrations (→ Stage 10).
- Migration volume measurement (→ C10 `cd-stage6-migration-volume-verification`).

## Impact

- Affected specs: none (`skip_specs: true` — operational verification gate; contract lives in docs/ci-cd/stage-6-deploy-staging-adjusted.md). The earlier `cd-staging-deploy` reference is retracted: no such capability exists.
- Affected code: `apps/server/src/app.ts`, `scripts/ci/deployment-smoke.mjs`, `scripts/ci/deployment-smoke.test.mjs`, `.github/workflows/deploy.yml`, `scripts/ci/stage-aggregator-verdict.mjs`, `scripts/ci/stage-aggregator-verdict.test.mjs`
- Esfuerzo: **M** (medium)
- Bloqueante para: C10 (migration volume verification requires a green deploy with smoke passed)

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — workflow enabled + `STAGING_URL` configured (external path: domain + TLS + WAF).
- C2 (`cd-stage6-deploy-by-digest`) — digest for equality check (pass `EXPECTED_DIGEST` from `ecr-push` job output).
- C3 (`cd-stage6-db-migrations-staging`) — migrations applied before smoke; reuse one-off task pattern + IAM delta.
- C5 (`cd-stage6-iac-terraform`) — WAF/TLS as IaC resources (for external path validation); optional for script development.
- AWS hitos 5.x/6.x (ALB, domain, WAF, TLS cert).

## skip_specs

This change is operational (workflow + scripts + endpoint). `skip_specs: true` with rationale: the smoke test is a verification gate, not a behavioral spec change. (The earlier "affected spec `cd-staging-deploy`" claim is retracted: no such capability exists.) Contract lives in `docs/ci-cd/stage-6-deploy-staging-adjusted.md` and `ci-cd-pipeline-empresarial.md`.

## Decisions

- **Production smoke (decision 8):** Default OFF. Staging-only deployment smoke. Production relies on existing circuit breaker + `/health` + digest verification already in `deploy-production`. Can be enabled later via `CANARY_ENABLED`-style env toggle.
- **ECS healthCheck:** Stays on `/health` (liveness). `/ready` is used by the smoke script externally, not by the ECS health check. This avoids false restarts during migration apply.
- **Representative request endpoint:** `/version` (if build metadata present in `version.json`), else a documented public read. No auth required.
- **TLS threshold:** ≥ 7 days remaining (fail-closed on any TLS error or < 7 days).
- **Canary window:** In-script, env-gated (`CANARY_ENABLED=true`, default off day 1). No aggregator skip authorization needed.

## Blocking from day 1

- Aggregator `stage6-testing-complete` is strict (`if: always()`, no skips authorized) and must be bound to ruleset 21227644 as required check (manual owner action, out-of-repo, same pattern as `Build Quality Complete` binding).
- Negative test: mismatched digest must fail the smoke (fail-closed).
- Script follows repo pattern: logic in testable module, workflow only invokes CLI. Unit tests in `deployment-smoke.test.mjs`.

## Risks

- Smoke test false positive on transient network blip → mitigated by single external pass + retry policy documented.
- Digest mismatch between deployed and verified image → fail-closed aborts.
- ECS healthCheck misconfiguration → caught by `/ready` endpoint verification.
