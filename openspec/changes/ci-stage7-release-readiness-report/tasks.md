# Tasks

## 1. Readiness report job

- [ ] 1.1 Add governance-release-readiness-report job to deploy.yml Stage 7 with needs: stage7-complete, if: always()
- [ ] 1.2 Implement verdict calculation (PASS if all gates pass, FAIL otherwise; evaluate needs.stage7-complete.result)
- [ ] 1.3 Produce job summary (markdown) with sections: functional, security, quality (each linking to run/artifact)
- [ ] 1.4 Produce readiness.json with verdict, timestamp, per-category results
- [ ] 1.5 Add links to runs/artifacts in the summary (verify scenario)
- [ ] 1.6 Upload readiness.json + manifest + waiver register as evidence artifact (retention-days: 90)
- [ ] 1.7 Follow workflow security conventions (harden-runner SHA-pinned, SHA-pinned actions, persist-credentials: false, least-privilege permissions, timeout-minutes)

## 2. Evidence manifest

- [ ] 2.1 Implement evidence manifest (commit SHA, digest of image, deployment/run ID, entorno, fecha)
- [ ] 2.2 Calculate SHA-256 of each evidence file (readiness.json, job summary, waiver register) — not relying on GitHub digest
- [ ] 2.3 Name artifact: evidence-release-readiness-<run_id>; gather input files via actions/download-artifact
- [ ] 2.4 Set retention-days: 90 on evidence artifact (consistent with acceptance-record)
- [ ] 2.5 Verify manifest does not include signature (deferred to Stage 5/10)

## 3. Waiver register

- [ ] 3.1 Create repo file docs/quality/waivers.json with schema: { id, type, description, owner, deadline, reason, created }
- [ ] 3.2 Implement waiver register generation (read waivers.json, include in evidence artifact)
- [ ] 3.3 Include a11y fingerprints, DAST findings, quarantined tests (referenced by run ID)
- [ ] 3.4 Verify waiver register includes owner + deadline + reason for each exception

## 4. Acceptance record consumption (NOT production — ci-stage7-acceptance-record owns production)

- [ ] 4.1 Download acceptance-record artifact from ci-stage7-acceptance-record
- [ ] 4.2 Read UAT sign-off (does NOT re-run UAT)
- [ ] 4.3 Read SoD exception if approver = author (produced by acceptance-record §6)
- [ ] 4.4 Include acceptance record summary in readiness report
- [ ] 4.5 Deliver readiness.json + manifest to Stage 9 (download step in deploy-production)

## 5. Verification

- [ ] 5.1 Run openspec validate ci-stage7-release-readiness-report
- [ ] 5.2 Verify report shows FAIL when any gate fails (if: always() + needs.\*.result)
- [ ] 5.3 Verify readiness.json contains verdict and per-category results
- [ ] 5.4 Verify SHA-256 correctness (re-hash and compare)
- [ ] 5.5 Verify retention-days is set to 90
- [ ] 5.6 Verify links to runs/artifacts in job summary
- [ ] 5.7 Verify waiver register includes owner + deadline + reason
- [ ] 5.8 Verify SoD exception is consumed (not duplicated) from acceptance-record

## 6. Stage 9 security gate consumption (CRITICAL 3 resolution)

- [ ] 6.1 Document security gate consumption: deploy-production SHALL consume stage7-security-complete (or readiness report) before promoting to production
- [ ] 6.2 If no change in Stage 9 owns this: register as Non-goal in DAST and API-sec proposals (remove "Stage 9 consumes" claim)
- [ ] 6.3 Verify that a DAST/BOLA failure in Stage 7 prevents production deploy
