# Tasks

## 1. Accessibility test scripts

- [ ] 1.1 Create accessibility test scripts in e2e/ with axe-core (@axe-core/playwright), iterating roles/pages
- [ ] 1.2 Configure tags wcag2a/aa, wcag21a/aa (blocking) and wcag22aa (advisory)
- [ ] 1.3 Implement violationFingerprints snapshot for baseline ratchet (reuse Stage 4 baseline)
- [ ] 1.4 Verify no exclude() or disableRules() are used
- [ ] 1.5 Add testInfo.attach for evidence (Acceptance record)

## 2. Stage 7 workflow

- [ ] 2.1 Add quality-a11y-audit job to deploy.yml Stage 7 with needs: stage7-testing-complete
- [ ] 2.2 Configure single job (not matrix) iterating roles
- [ ] 2.3 Add artifact upload for a11y results (if: always)
- [ ] 2.4 Verify job fails (fail-closed) on new violations

## 3. Aggregators

- [ ] 3.1 Create stage7-quality-complete aggregator (strict, no skips) with needs: quality-a11y-audit
- [ ] 3.2 Register mode stage7-quality in stage-aggregator-verdict.mjs with tests
- [ ] 3.3 Add stage7-quality-complete to stage7-complete needs (cross-change coordination with ci-stage7-e2e-regression)
- [ ] 3.4 Coordinate with ci-stage7-visual-regression: visual change adds itself to this aggregator (host pattern, like security)

## 4. Documentation

- [ ] 4.1 Document accessibility audit policy (blocking floor, advisory report, ratchet) in docs/ci-cd/
- [ ] 4.2 Create RTM in docs/traceability/ci-stage7-a11y-audit.md

## 5. Verification

- [x] 5.1 Run openspec validate ci-stage7-a11y-audit
- [ ] 5.2 Verify no exclude() or disableRules() in audit scripts
- [ ] 5.3 Verify wcag22aa is advisory (not blocking)
- [ ] 5.4 Verify evidence is attached for Acceptance record
