## 0. Systemic wiring (Stage 4 conventions)

- [ ] 0.1 Añadir job(s) a `needs` de `postbuild-analysis-complete` + path-scope en `stage-aggregator-verdict.mjs` (modo `postbuild-analysis`) + tests `npm run test:scripts`.
- [ ] 0.2 Adoptar convención de evidencia `evidence-sonarqube-<run_id>` (alert_status, `if: always()`, retención ≤400 días GH + export externo 7 años).
- [ ] 0.3 Consumir `transfer-package`/artifacts: cobertura unitaria Stage 2 (`coverage-merged-*`) + integración (esta caja), combinados en un único lcov.

## 1. Configuración de cobertura

- [ ] 1.1 Añadir reporter `lcov` a `apps/server/vitest.config.ts` y `apps/client/vitest.config.js`.
- [ ] 1.2 Definir paso de merge (unit + integration) en un único lcov antes del scan.
- [ ] 1.3 Añadir script `test:coverage:integration` en `apps/server/package.json`.

## 2. CI

- [ ] 2.1 Activar/ajustar jobs `client-sonarqube`/`server-sonarqube` en Stage 4 con `fetch-depth: 0`, `sonar.scm.revision`, `sonar.javascript.lcov.reportPaths`.
- [ ] 2.2 Añadir `sonar.qualitygate.wait=true` (timeout 300 s).
- [ ] 2.3 Añadir step de captura de `alert_status` vía API con `if: always()` → evidencia.
- [ ] 2.4 Limpiar depcheck: jobs + agregador + verdict script (Stage 2 cubre con knip).

## 3. Wiring

- [ ] 3.1 Añadir `test-integration` a `needs` del job Sonar.
- [ ] 3.2 Actualizar set de skips autorizados en `stage-aggregator-verdict.mjs` + tests.

## 4. Specs

- [ ] 4.1 Delta spec sobre `config-correctness` (advisory → wait=true bloqueante).
- [ ] 4.2 Delta spec sobre `ci-prebuild-substage-structure` si se consolida a 1 análisis monorepo.

## 5. Verificación

- [ ] 5.1 `openspec validate ci-stage4-sonar-quality-gate --strict`.
- [ ] 5.2 Actionlint + `npm run test:scripts`.
- [ ] 5.3 PR de prueba con token antes del flip a bloqueante.
- [ ] 5.4 Verificar combinación de lcov (unit + integration) con c8 en una muestra antes de confiar en el merge.
- [ ] 5.5 Provisionar `SONAR_TOKEN`/`SONAR_HOST_URL` como prerrequisito de activación (guard de fork-PR heredado).
- [ ] 5.6 Resolver ambigüedad "UN solo análisis": conservar IDs `client-sonarqube`/`server-sonarqube` (decisión D1).
