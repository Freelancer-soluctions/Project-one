# Tasks

## 1. Unify blob paths to `.vitest/blob/` + merge configs + consistency test

- [ ] 1.1 Verify in CI logs if "vitest blob reports missing" appears on client coverage merge gate (latest run)
- [ ] 1.2 If broken: change client test commands to use `.vitest/blob/` path (mirror server's explicit `--outputFile.blob`) OR repoint ci.yml to `.vitest/blob/` and use `--merge-reports=.vitest/blob`
- [ ] 1.3 Mirror server pattern: add `--outputFile.blob=.vitest-reports/blob.json` to `test:coverage:ci` and `test:changed:ci` in `apps/client/package.json` (if explicit path chosen)
- [ ] 1.4 Verify that `ci.yml` validates/uploads/merges from the same directory
- [ ] 1.5 Add consistency test: assert blob path in config matches ci.yml download path

## 2. Fix `client-coverage` `if` condition

- [ ] 2.1 Change `if: ${{ !cancelled() && needs.test-unit-client.result == 'success' }}` to `!= 'skipped'` (ci.yml:1470)
- [ ] 2.2 Verify spec `coverage-merge-gate` §"Gate post-merge se ejecuta cuando una shard falla" matches new condition
- [ ] 2.3 Verify in CI that client-coverage runs when a shard fails

## 3. Retry + timing

- [ ] 3.1 Add retry mechanism on merge failure (transient artifact download failure)
- [ ] 3.2 Add merge timing metrics (merge duration, artifact download time)
- [ ] 3.3 Publish timing to step summary
- [ ] 3.4 Verify retry reduces false failures

## 4. Flaky index rename + `test-unit-client-merge` JUnit bridge

- [ ] 4.1 Rename `flaky-evidence-client` artifact to include shard index (`flaky-evidence-client-${{ matrix.shard || 1 }}`)
- [ ] 4.1b Update bridge downloads to pattern `flaky-evidence-<ws>-shard-*` + `merge-multiple` with presence validation (ci.yml:1494-1497, 1611-1614)
- [ ] 4.1c Grep consumers (flaky-weekly.yml) to verify prefix compatibility
- [ ] 4.2 Create `test-unit-client-merge` bridge job: download all shard JUnit artifacts, merge, publish one check per workspace
- [ ] 4.3 Verify JUnit check is unique per workspace
- [ ] 4.4 Verify no artifact collision with N=2

## 5. Retention 14d + F4 floor verification

- [ ] 5.1 Change `retention-days: 3 → 14` in both shard uploads (ci.yml:1059, 1406), then verify
- [ ] 5.2 Verify integration coverage floor (10%) is enforced (drop `|| true` if not already)
- [ ] 5.3 Verify retention-days: 14 on all coverage artifacts

## 6. Narrow advisory

- [ ] 6.1 Add coverage block (`reportsDirectory`, reporters) to `vitest.narrow.config.ts` AND enable `--coverage` in `test:integration:narrow`
- [ ] 6.2 Upload narrow coverage as advisory artifact
- [ ] 6.3 Verify narrow coverage report is generated

## 7. Mutation merge

- [ ] 7.1 Verify `mutation-sharding.mjs` produces per-shard reports
- [ ] 7.2 Verify existing `mutation-sharding.mjs merge` produces correct union (paths: `shards/shard-N/mutation.json`)
- [ ] 7.3 Verify mutation score is complete after merge

## 8. E2E coverage advisory

- [ ] 8.1 Add Playwright `startJSCoverage`/`stopJSCoverage` to E2E tests
- [ ] 8.2 Convert V8 to lcov via `v8-to-istanbul`
- [ ] 8.3 Upload E2E coverage as advisory artifact
- [ ] 8.4 Create fixed-name `e2e-coverage` bridge job (download, presence validation, lcov merge, summary)
- [ ] 8.5 Verify E2E coverage appears in Sonar (advisory)

## 9. Verificación

- [ ] 9.0 Agregar `Test:` types a todos los scenarios de los 5 delta specs
- [ ] 9.1 Ejecutar `openspec validate coverage-merge-gate-sota --strict` — pasa
- [ ] 9.2 Ejecutar `npm run docs:check` — sin hallazgos
- [ ] 9.3 Verificar que CI jobs modificados son válidos (actionlint)
- [ ] 9.4 Actualizar `docs/traceability/coverage-merge-gate-sota.md` RTM
- [ ] 9.5 Verificar que coverage merge gate sigue funcionando (dry run en PR de prueba)
