# Tasks

## 1. BOLA/BFLA tests

- [x] 1.1 Create authorization test scripts in e2e/security/ (subdirectory to avoid Playwright discovery by Stage 4 @critical) with accounts A/B from Stage 4 matrix — `e2e/security/authz-matrix.json` + `authz-ab.mjs`
- [x] 1.2 Verify tests cover both permitted (200) and denied (403) access — accountA admin 200; accountB user 403; anónimo 401
- [x] 1.3 Verify tests fail (fail-closed) when unauthorized access is detected — 200 en caso denegado falla; cubierto con fetch simulado en `scripts/ci/api-security.test.mjs`
- [x] 1.4 Verify scripts are NOT picked up by Playwright testMatch (`e2e/playwright.config.js` uses testDir: './tests', testMatch: '\*_/_.spec.js') — scripts en `e2e/security/` fuera de `./tests`

## 2. Rate-limit burst test

- [x] 2.1 Create k6 burst test script with custom Counter for 429 responses — `new Counter('rate_limit_429')`
- [x] 2.2 Add Threshold (count>=1) to fail if no 429 received — `rate_limit_429: ['count>=1']`, sin `http_req_failed`
- [x] 2.3 Implement config parity check (auth-specific limiters + deployed config staging vs production) — `scripts/ci/rate-limit-parity.mjs` con `vars.STAGING_RATE_LIMIT_CONFIG` / `vars.PROD_RATE_LIMIT_CONFIG`
- [x] 2.4 Configure isolated account and IP for burst test — `secrets.RATE_LIMIT_TEST_EMAIL` + runner efímero
- [x] 2.5 Set execution order: rate-limit burst runs LAST in the stage — `needs: [security-api-authz-ab]`

## 3. Stage 7 workflow

- [x] 3.1 Add security-api-authz-ab job to deploy.yml Stage 7 with needs: security-dast-active-scan
- [x] 3.2 Add security-api-rate-limit-burst job with needs: security-api-authz-ab
- [x] 3.3 Add artifact upload for test results (if: always) — JUnit/JSON y k6 summary/log
- [ ] 3.4 Verify jobs fail (fail-closed) on authorization or rate-limit failure — comportamiento fail-closed cubierto por tests unitarios y thresholds; corrida real contra staging pendiente (sin `STAGING_URL` ni secretos)

## 4. Aggregators

- [x] 4.1 Add both jobs to stage7-security-complete aggregator needs (hosted by ci-stage7-dast-active-scan)

## 5. Documentation

- [x] 5.1 Document toolchain: k6 via mise exec (`aqua:grafana/k6` 2.4.0 en `mise.toml`/`mise.lock`); BOLA/BFLA scripts in e2e/security/; docs/ci-cd/stage7-security.md
- [x] 5.2 Create RTM in docs/traceability/ci-stage7-api-security-testing.md

## 6. Verification

- [x] 6.1 Run openspec validate ci-stage7-api-security-testing
- [x] 6.2 Verify BOLA/BFLA tests use Stage 4 authorization matrix — misma matriz rol × endpoint → 200/403/401
- [x] 6.3 Verify rate-limit burst uses k6 Counter + Threshold (not http_req_failed) — test estático en `scripts/ci/api-security.test.mjs`
- [x] 6.4 Verify config parity precondition blocks on mismatch — `scripts/ci/rate-limit-parity.test.mjs`
