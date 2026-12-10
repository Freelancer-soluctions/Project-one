## Contexto

Análisis SonarQube único en Stage 4 (Grupo B), combinando cobertura unitaria (Stage 2) + integración (esta caja).

## Decisiones

- D1 — Topología: conservar IDs `client-sonarqube`/`server-sonarqube` (2 proyectos) para minimizar enmiendas de specs maestros (`ci-prebuild-substage-structure`).
- D2 — Merge lcov: añadir reporter `lcov` a ambos vitest configs + combinar unit + integration en un único lcov antes del scan (`sonar.javascript.lcov.reportPaths`).
- D3 — Wiring: `server-sonarqube` necesita `test-integration`; `client-sonarqube` solo cobertura Stage 2. Consumir `coverage-merged-*` (Stage 2) en vez de shards crudos.
- D4 — Skip propagation: actualizar `stage-aggregator-verdict.mjs` (modo `postbuild-analysis`) + tests `npm run test:scripts` al cambiar el set de `if:false`/activación.
- D5 — Delta spec sobre `config-correctness`: advisory+`continue-on-error` → `wait=true` bloqueante con política gradual ratchet (sustituyendo el mecanismo completo).
- D8 — Delta spec MODIFIED de `ci-prebuild-substage-structure`: depcheck fuera de `postbuild-analysis-complete.needs` + escenarios actualizados.
- D6 — Captura de `alert_status` vía API (`api/qualitygates/project_status`) con `if: always()` → evidencia para Stage 9.
- D7 — Limpieza de depcheck: jobs + agregador + verdict script (Stage 2 cubre con knip).

## Migración / Rollback

- Nuevos jobs + enmiendas; rollback = revertir.
- Activación por fases: `if:false` documentado → ciclo informativo ≥1 con criterio de graduación (gate en verde/amber conocido, sin COE, wait=false durante el ciclo) → flip a `wait=true` (timeout 300 s).
- Guard de fork-PR heredado del patrón de `ci-quality-dag`.
