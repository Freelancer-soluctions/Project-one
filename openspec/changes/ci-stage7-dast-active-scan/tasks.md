# Tasks

## 1. ZAP Automation Framework config

- [x] 1.1 Create `zap-af.yaml` with activeScan job, auth context, and mandatory limits
- [x] 1.2 Configure maxScanDurationInMins, maxRuleDurationInMins, threadPerHost, delayInMs
- [x] 1.3 Configure Monitor Job Test (stats.responseTime, stats.code 5xx) with in-memory statistics enabled
- [x] 1.4 Configure auth context (JSON auth via `/api/v1/auth/signin`) for staging
- [ ] 1.5 Verify zap-af.yaml parses correctly (docker run zaproxy/zap-stable zap.sh -cmd -autorun zap-af.yaml) — YAML parseado y validado por `scripts/ci/security-dast.test.mjs`; ejecución real con Docker/ZAP contra staging pendiente (sin `STAGING_URL`/credenciales `DAST_USER_*`)

## 2. Stage 7 workflow

- [x] 2.1 Add security-dast-active-scan job to deploy.yml Stage 7 with needs: stage7-testing-complete
- [x] 2.2 Configure host whitelist guard (fail-closed if target is not staging) — `security-dast.mjs guard-target`
- [x] 2.3 Configure artifact upload for scan result (SARIF/JSON/HTML, if: always) — `evidence-security-dast-active-scan-<run_id>`
- [x] 2.4 Set job timeout (30 min) and verify limits are enforced — timeout 30 min; `validate-config` falla si faltan límites o se exceden
- [x] 2.5 Exclude destructive endpoints from scan scope — `excludePaths` en `zap-af.yaml`

## 3. Aggregators

- [x] 3.1 Create stage7-security-complete aggregator (strict, no skips) with needs: [security-dast-active-scan] (API Security añade sus jobs en su change)
- [x] 3.2 Register mode stage7-security in stage-aggregator-verdict.mjs with tests
- [x] 3.3 Add stage7-security-complete to stage7-complete needs
- [x] 3.4 Verify aggregator fails when DAST scan fails — cubierto en `stage-aggregator-verdict.test.mjs`

## 4. Documentation

- [x] 4.1 Document ZAP active scan policy (limits, auth, emergency cutoff) in docs/ci-cd/stage7-security.md
- [x] 4.2 Create RTM in docs/traceability/ci-stage7-dast-active-scan.md (requirement→test mapping)
- [x] 4.3 Document toolchain: ZAP runs via Docker image `ghcr.io/zaproxy/zaproxy:2.17.1` (equivalente pineado a zaproxy/zap-stable) in CI; k6 via mise exec (aqua:grafana/k6 2.4.0); Prowler via uv/pip pinned. Exception to mise-only rule: ZAP requires Docker image for Automation Framework support.

## 5. Verification

- [x] 5.1 Run openspec validate ci-stage7-dast-active-scan
- [x] 5.2 Verify scan does not run against production (host whitelist guard) — unit tests de `validateStagingTarget` + guard step fail-closed
- [ ] 5.3 Verify Monitor Job Test terminates scan on degradation — config/thresholds validados estáticamente; terminación real pendiente de corrida ZAP contra staging
- [x] 5.4 Verify artifact is uploaded for Stage 9 consumption — upload `if: always()` verificado en workflow; contrato en `docs/quality/test-evidence-convention.md` §5.2
