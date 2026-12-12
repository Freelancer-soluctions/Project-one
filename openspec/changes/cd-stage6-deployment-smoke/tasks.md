# Change: cd-stage6-deployment-smoke

## Tasks

### 0. Prerequisites (artifacts & aggregator mode)

- [ ] 0.1 Add `.openspec.yaml` with `skip_specs: true` (done — verify with `openspec validate --strict`).
- [ ] 0.2 Register mode `stage6-testing` in `scripts/ci/stage-aggregator-verdict.mjs` (strict: no skips authorized, like `ci-complete`/`build-quality`) + extend `stage-aggregator-verdict.test.mjs`.
- [ ] 0.3 Run `openspec validate cd-stage6-deployment-smoke --strict` and confirm no errors.

### 1. /ready endpoint

- [ ] 1.1 Add `GET /ready` in `apps/server/src/app.ts`: raw query `SELECT COUNT(*) FROM "_prisma_migrations" WHERE "finished_at" IS NULL`; 1000 ms timeout; any error/timeout → 503; response body limited to `{ status, timestamp }` (no DB details). Table missing → 503.
- [ ] 1.2 Keep `/health` as liveness + degraded (503 if DB unreachable) — do not break existing consumers.
- [ ] 1.3 Decide ECS task-def `healthCheck` stays on `/health` (liveness) — document decision (do not migrate to `/ready`).
- [ ] 1.4 Add unit tests: DB up + migrations applied → 200; DB down → 503; pending migration → 503; table missing → 503.

### 2. Deployment smoke script

- [ ] 2.1 Create `scripts/ci/deployment-smoke.mjs` (testable module, CLI entry point) following repo pattern.
- [ ] 2.2 Implement checks: (a) `GET /health` → 200; (b) `GET /ready` → 200; (c) digest equality via `deploy-digest-verify.mjs` (pass `EXPECTED_DIGEST` from `ecr-push` job output, fail-closed); (d) `prisma migrate status` in ECS one-off task (exit ≠ 0 → fail; reuse C3 pattern + IAM delta); (e) TLS cert validity (`openssl s_client`/`curl -checkend` on public domain, ≥ 7 days remaining, SNI verified, fail-closed on any TLS error); (f) one representative read request → 200 (endpoint: `/version` if build metadata present, else documented public read; no auth); (g) optional canary window 2-5 min, in-script env-gated (`CANARY_ENABLED=true`, default off), sample error-rate (ALB 5XX + smoke failure rate) against configurable threshold.
- [ ] 2.3 Create `scripts/ci/deployment-smoke.test.mjs` with unit tests for each check (mock HTTP, mock AWS, mock cert).
- [ ] 2.4 Ensure script outputs structured JSON report + exit code (0 = pass, 1 = fail).

### 3. Wiring in deploy.yml

- [ ] 3.1 Add deployment-smoke step in `deploy-staging` after existing health check (`deploy.yml:694-716`), replacing ad-hoc health-check polling only. Keep `npm run test:smoke` (Stage 7 app-level smoke) separate.
- [ ] 3.2 Add deployment-smoke step in `deploy-production` only if decided (default: staging-only; document decision).
- [ ] 3.3 Add comments stating this is NOT the Smoke Suite of Stage 7 (journeys).
- [ ] 3.4 Verify `STAGING_URL` is the external path (domain + TLS + WAF), not ALB DNS direct.
- [ ] 3.5 Document IAM/secret prerequisites for ECS one-off `migrate status` (coordinate with C3).

### 4. Aggregator (blocking from day 1)

- [ ] 4.1 Create `stage6-testing-complete` job: `if: always()`, `needs: [deployment-smoke]`, strict (no skips authorized), mode `stage6-testing`.
- [ ] 4.2 Bind `stage6-testing-complete` to ruleset 21227644 as required check (manual owner action, out-of-repo).
- [ ] 4.3 Negative test: mismatched digest must fail the smoke (verify fail-closed behavior).

### 5. Documentation

- [ ] 5.1 Update `docs/ci-cd/stage-6-deploy-staging-adjusted.md` with new TESTING section.
- [ ] 5.2 Document Stage 6 vs Stage 7 boundary (smoke test = infra/deploy verification; smoke suite = user journeys).
- [ ] 5.3 Verify consistency with already-updated TESTING box in `ci-cd-pipeline-empresarial.md`.

### 6. Verification

- [ ] 6.1 Run `openspec validate cd-stage6-deployment-smoke --strict` and confirm no errors.
- [ ] 6.2 Run unit tests for `deployment-smoke.mjs` and confirm green.
- [ ] 6.3 Run `deploy.yml` end-to-end (staging) and confirm smoke passes.
- [ ] 6.4 Verify TLS cert check catches an expired cert (negative test).
