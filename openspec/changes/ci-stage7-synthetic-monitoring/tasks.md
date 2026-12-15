# Tasks

## 1. Synthetic monitoring workflow (created but disabled)

- [ ] 1.1 Create `.github/workflows/synthetic-monitoring.yml` with schedule COMMENTED and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`
- [ ] 1.2 Integrate test-data fixtures: update synthetic scripts to use fixtures from `ci-stage7-test-data-isolation`; verify no hardcoded test data
- [ ] 1.3 Configure Playwright @smoke against production URL (`BASE_URL`)
- [ ] 1.4 Add browser installation step (`npx playwright install --with-deps`)
- [ ] 1.5 Add artifact upload for synthetic monitoring results (if: failure)

## 2. Stage 7 validation job

- [ ] 2.1 Add `monitoring-synthetic-probe` job to `.github/workflows/deploy.yml` (Stage 7) with `needs: governance-ci-budget-check` (budget verification before synthetic validation); verify job appears in workflow
- [ ] 2.2 Implement validation: scripts exist, frequency policy is correct, @smoke tests pass against staging
- [ ] 2.3 Verify job fails (fail-closed) if scripts or frequency are invalid

## 3. Documentation

- [ ] 3.1 Document Checkly Hobby decision (not for production) in `docs/ci-cd/`
- [ ] 3.2 Document Datadog Synthetics pricing (de pago, no viable sin presupuesto)
- [ ] 3.3 Document frequency policy (6h, not hourly)

## 4. Verification

- [ ] 4.1 Run `openspec validate ci-stage7-synthetic-monitoring` and verify all artifacts pass
- [ ] 4.2 Verify workflow file exists with schedule COMMENTED and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`
- [ ] 4.3 Verify Stage 11 activation steps: uncomment schedule and set env var
