## 0. Systemic wiring (Stage 4 conventions)

- [x] 0.1 Adoptar convención de evidencia `evidence-client-sonarqube-<run_id>` / `evidence-server-sonarqube-<run_id>` (alert_status, `if: always()`, retención ≤400 días GH + export externo 7 años).
- [x] 0.2 Consumir artifacts: cobertura unitaria Stage 2 (`coverage-merged-*`) + integración (db-contract-testing-update, `coverage-integration-server`), combinados en un único lcov.

## 1. Configuración de cobertura

- [x] 1.1 Añadir reporter `lcov` a `apps/client/vitest.config.js` (el server ya lo añade db-contract-testing-update).
- [x] 1.2 Definir paso de merge (unit + integration) en un único lcov antes del scan.
- [x] 1.3 Añadir script `test:coverage:integration` en `apps/server/package.json` (cubierto por db-contract-testing-update; aquí solo referencia).

## 2. CI

- [x] 2.1 Activar/ajustar jobs `client-sonarqube`/`server-sonarqube` en Stage 4 con `fetch-depth: 0`, `sonar.scm.revision`, `sonar.javascript.lcov.reportPaths`.
- [x] 2.2 Añadir `sonar.qualitygate.wait` (timeout 300 s), activado por `vars.SONAR_QUALITY_GATE_WAIT` para el ciclo gradual.
- [x] 2.3 Añadir step de captura de `alert_status` vía API con `if: always()` → evidencia.
- [x] 2.4 Limpiar depcheck: jobs + agregador + verdict script (Stage 2 cubre con knip).
- [x] 2.5 Neces por job: `server-sonarqube` necesita `test-integration`; `client-sonarqube` solo cobertura Stage 2.
- [x] 2.6 Definir semántica de skip-authorization del modo `postbuild-analysis` (path-scope client/server + condición fork-PR vía nuevo input al verdict script) + tests en `stage-aggregator-verdict.test.mjs`.
- [x] 2.7 Guard de fork-PR heredado del patrón `ci-quality-dag` (task 3.1 archivado).

## 3. Wiring

- [x] 3.1 Añadir `test-integration` a `needs` de `server-sonarqube`.
- [x] 3.2 Actualizar set de skips autorizados en `stage-aggregator-verdict.mjs` + tests.

## 4. Specs

- [x] 4.1 Delta spec MODIFIED de `config-correctness` (advisory → wait=true bloqueante, sustituyendo el mecanismo `sonar-quality-gate-check + continue-on-error` completo).
- [x] 4.2 Delta spec MODIFIED de `ci-prebuild-substage-structure` (depcheck fuera de `postbuild-analysis-complete.needs` + escenarios actualizados).
- [x] 4.3 Actualizar tabla de `docs/learning/quality-gates.md` + `quality-policy.md` §4.2 con el modo final (blocking/wait=true).

## 5. Verificación

- [x] 5.1 `openspec validate ci-stage4-sonar-quality-gate --strict`.
- [x] 5.2 Actionlint + `npm run test:scripts`.
- [ ] 5.3 PR de prueba con token antes del flip a bloqueante.
- [ ] 5.4 Verificar combinación de lcov (unit + integration) con c8 en una muestra antes de confiar en el merge (asertar presencia de lcov.info/coverage-summary.json en AMBOS coverage-merged-\*).
- [ ] 5.5 Provisionar `SONAR_TOKEN`/`SONAR_HOST_URL` como prerrequisito de activación.
- [ ] 5.6 Criterio de graduación del ciclo informativo (≥1 ciclo completo en verde/amber, sin COE) antes de poner `SONAR_QUALITY_GATE_WAIT=true`.
