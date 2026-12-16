# Tasks

## 1. ZAP Automation Framework config

- [ ] 1.1 Create `zap-af.yaml` with activeScan job, auth context, and mandatory limits
- [ ] 1.2 Configure maxScanDurationInMins, maxRuleDurationInMins, threadPerHost, delayInMs
- [ ] 1.3 Configure Monitor Job Test (stats.responseTime, stats.code 5xx) with in-memory statistics enabled
- [ ] 1.4 Configure auth context (form/JSON/script/browser-based) for staging
- [ ] 1.5 Verify zap-af.yaml parses correctly (docker run zaproxy/zap-stable zap.sh -cmd -autorun zap-af.yaml)

## 2. Stage 7 workflow

- [ ] 2.1 Add security-dast-active-scan job to deploy.yml Stage 7 with needs: stage7-testing-complete
- [ ] 2.2 Configure host whitelist guard (fail-closed if target is not staging)
- [ ] 2.3 Configure artifact upload for scan result (SARIF/JSON, if: always)
- [ ] 2.4 Set job timeout (30 min) and verify limits are enforced
- [ ] 2.5 Exclude destructive endpoints from scan scope

## 3. Aggregators

- [ ] 3.1 Create stage7-security-complete aggregator (strict, no skips) with needs: [security-dast-active-scan]; API Security adds its jobs in its own change; verify aggregator fails when DAST fails
- [ ] 3.2 Register mode stage7-security in stage-aggregator-verdict.mjs with tests
- [ ] 3.3 Add stage7-security-complete to stage7-complete needs
- [ ] 3.4 Verify aggregator fails when DAST scan fails

## 4. Documentation

- [ ] 4.1 Document ZAP active scan policy (limits, auth, emergency cutoff) in docs/ci-cd/
- [ ] 4.2 Create RTM in docs/traceability/ci-stage7-dast-active-scan.md (requirement→test mapping)
- [ ] 4.3 Document toolchain: ZAP runs via Docker image (zaproxy/zap-stable) in CI; k6 via mise exec or npm; Prowler via mise or pip. Exception to mise-only rule: ZAP requires Docker image for Automation Framework support.

## 5. Verification

- [ ] 5.1 Run openspec validate ci-stage7-dast-active-scan
- [ ] 5.2 Verify scan does not run against production (host whitelist guard)
- [ ] 5.3 Verify Monitor Job Test terminates scan on degradation
- [ ] 5.4 Verify artifact is uploaded for Stage 9 consumption
