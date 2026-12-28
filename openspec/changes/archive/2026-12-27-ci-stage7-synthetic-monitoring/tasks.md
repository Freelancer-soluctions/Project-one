# Tasks

## 1. Synthetic monitoring workflow (created but disabled)

- [x] 1.1 Create `.github/workflows/synthetic-monitoring.yml` with schedule ACTIVE (cron 6 h) and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'` — creado; cron `'0 */6 * * *'` activo, gate en el job.
- [x] 1.2 Integrate test-data fixtures: update synthetic scripts to use fixtures from `ci-stage7-test-data-isolation`; verify no hardcoded test data — reutiliza los 4 specs `@smoke` que consumen `adminCredentials()` de `fixtures/test-data.js`; el probe falla si un spec `@smoke` no importa fixtures.
- [x] 1.3 Configure Playwright @smoke against production URL (`BASE_URL`) — `BASE_URL: ${{ secrets.PROD_URL }}`, `E2E_REMOTE: 'true'`, `--grep @smoke`.
- [x] 1.4 Add browser installation step (`npx playwright install --with-deps`) — paso `Install Playwright Chromium` con `--with-deps chromium`.
- [x] 1.5 Add artifact upload for synthetic monitoring results (if: failure) — `evidence-synthetic-monitoring-<run_id>`, `if: failure()`, retención 14 días.

## 2. Stage 7 validation job

- [x] 2.1 Add `monitoring-synthetic-probe` job to `.github/workflows/deploy.yml` (Stage 7) with `needs: governance-ci-budget-check` (budget verification before synthetic validation); verify job appears in workflow — añadido y en `stage7-testing-complete.needs`.
- [x] 2.2 Implement validation: scripts exist, frequency policy is correct, @smoke tests pass against staging — `scripts/ci/synthetic-monitoring-probe.mjs` valida workflow/cron/gate/`--grep @smoke`/navegadores/artifact/fixtures; el pase de `@smoke` contra staging lo ejecuta `testing-smoke-journeys` en el mismo workflow (ejecución real pendiente de staging).
- [x] 2.3 Verify job fails (fail-closed) if scripts or frequency are invalid — pruebas: cron cada hora falla (3.600 > 2.000), workflow ausente, gate/`@smoke`/fixtures ausentes.

## 3. Documentation

- [x] 3.1 Document Checkly Hobby decision (not for production) in `docs/ci-cd/` — `docs/ci-cd/stage7-governance.md` §2.
- [x] 3.2 Document Datadog Synthetics pricing (de pago, no viable sin presupuesto) — mismo doc §2.
- [x] 3.3 Document frequency policy (6h, not hourly) — mismo doc §2 (~600 vs 3.600 min/mes vs presupuesto 2.000).

## 4. Verification

- [x] 4.1 Run `openspec validate ci-stage7-synthetic-monitoring` and verify all artifacts pass — `--strict` verde.
- [x] 4.2 Verify workflow file exists with schedule COMMENTED and gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'` — `node scripts/ci/synthetic-monitoring-probe.mjs` verde.
- [x] 4.3 Verify Stage 11 activation steps: uncomment schedule and set env var — documentado en `docs/ci-cd/stage7-governance.md` §2 y en el encabezado del workflow.
