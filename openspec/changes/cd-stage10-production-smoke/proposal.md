# cd-stage10-production-smoke

## Why

Implementa el box TESTING (Stage 10 produccion) definido en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.10 y el diagrama §23.3. Production Smoke Tests — journeys criticos SOLO LECTURA por la ruta publica real, despues del 100% promovido y de la invalidacion de CDN. Subconjunto @smoke-prod de los journeys @smoke de Stage 7 restringido a lectura. Identidad dedicada de solo lectura. Guard estatico anti-escritura. Trafico marcado. Credenciales de repo (Free privado). Timeout 2-5 min, fail-fast. Reintentos 0. Evidencia JUnit + traces. Fallo -> Auto-rollback [FF] de DEPLOY (blue-green: scaleDownDelaySeconds > smoke+CDN; canary: probar en staging; si no seguro -> roll-forward [F1]). Salida PASS/FAIL -> Deployment event record.

## What Changes

- Production Smoke Tests — journeys criticos SOLO LECTURA por la ruta publica real, despues del 100% promovido y de la invalidacion de CDN. Subconjunto @smoke-prod de los journeys @smoke de Stage 7 restringido a lectura. Identidad dedicada de solo lectura. Guard estatico anti-escritura. Trafico marcado. Credenciales de repo (Free privado). Timeout 2-5 min, fail-fast. Reintentos 0. Evidencia JUnit + traces. Fallo -> Auto-rollback [FF] de DEPLOY (blue-green: scaleDownDelaySeconds > smoke+CDN; canary: probar en staging; si no seguro -> roll-forward [F1]). Salida PASS/FAIL -> Deployment event record.

## Capabilities

- New: cd-stage10-production-smoke

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 TESTING)
- Affected scripts: scripts/ci/ (guard anti-escritura), Playwright config
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/ci-cd/stage7-e2e-regression.md, docs/traceability/cd-stage10-production-smoke.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- Deployment event record (GOVERNANCE, Stage 10) consume PASS/FAIL + evidencia.
- Stage 11 consume el trafico marcado para exclusion de KPI/SLO.

## Dependencias

- cd-stage10-cdn-invalidation
- cd-stage10-canary-analysis-rollback (rollback [FF])
- cd-stage10-deploy-aggregator-topology (membership)
- cd-stage9-acceptance-verification (ruta hotfix [F1])

## Non-goals

- No repite Stage 6 (Deployment Smoke Test), Stage 7 (regresion E2E completa/UAT), Stage 7 SECURITY (DAST/BOLA) ni Stage 8 (performance).
- No activa Synthetic Monitoring (movido a Stage 11).
- No implementa la fase CONTRACT.

## Riesgos

- Mecanismo de rollback en canary no documentado para undo/abort; debe probarse en staging.
- blue-green scaleDownDelaySeconds default 30s insuficiente; debe superar smoke + invalidacion CDN.
- Cuota de 2,000 min/mes del plan Free: ~5 min/deploy.

## Veredicto blocking/advisory

- Bloqueante (gate de release). Advisory interno: timeout a calibrar, subset @smoke-prod, rollback canary a probar en staging, scaleDownDelaySeconds.
