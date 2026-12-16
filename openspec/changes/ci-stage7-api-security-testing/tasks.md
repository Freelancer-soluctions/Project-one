# Tasks

## 1. BOLA/BFLA tests

- [ ] 1.1 Create authorization test scripts in e2e/ using accounts A/B from Stage 4 matrix
- [ ] 1.2 Verify tests cover both permitted (200) and denied (403) access
- [ ] 1.3 Verify tests fail (fail-closed) when unauthorized access is detected

## 2. Rate-limit burst test

- [ ] 2.1 Create k6 burst test script with custom Counter for 429 responses
- [ ] 2.2 Add Threshold (count>=1) to fail if no 429 received
- [ ] 2.3 Implement config parity check (staging vs production rate-limit config)
- [ ] 2.4 Configure isolated account and IP for burst test
- [ ] 2.5 Set execution order: rate-limit burst runs LAST in the stage

## 3. Stage 7 workflow

- [ ] 3.1 Add security-api-authz-ab job to deploy.yml Stage 7 with needs: security-dast-active-scan
- [ ] 3.2 Add security-api-rate-limit-burst job with needs: security-api-authz-ab
- [ ] 3.3 Add artifact upload for test results (if: always)
- [ ] 3.4 Verify jobs fail (fail-closed) on authorization or rate-limit failure

## 4. Aggregators

- [ ] 4.1 Add both jobs to stage7-security-complete aggregator needs (hosted by ci-stage7-dast-active-scan)

## 5. Verification

- [ ] 5.1 Run openspec validate ci-stage7-api-security-testing
- [ ] 5.2 Verify BOLA/BFLA tests use Stage 4 authorization matrix
- [ ] 5.3 Verify rate-limit burst uses k6 Counter + Threshold (not http_req_failed)
- [ ] 5.4 Verify config parity precondition blocks on mismatch
