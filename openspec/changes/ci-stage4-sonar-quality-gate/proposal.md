## Why

La caja QUALITY (Grupo B) del Stage 4 exige UN solo análisis de SonarQube por PR/commit, combinando la cobertura unitaria (artifact de Stage 2) y la de integración (esta caja) en un único lcov antes del scan, con gate "Sonar way" sobre código nuevo y `sonar.qualitygate.wait=true`. Hoy no existe ningún change que lo cubra: los jobs `client-sonarqube`/`server-sonarqube` están `if: false` (sin `SONAR_TOKEN`) y `config-correctness` manda modo advisory con `continue-on-error`, en conflicto con la caja.

## What Changes

- Añadir job(s) de SonarQube en Stage 4 (post-build) que consumen el artifact de cobertura de Stage 2 + el de integración (db-contract-testing-update), los combinan en un único lcov y ejecutan un solo scan por PR/commit.
- Declarar fetch-depth: 0, sonar.scm.revision, sonar.javascript.lcov.reportPaths al lcov combinado.
- Gate "Sonar way" sobre código nuevo (cobertura ≥ 80%, duplicación ≤ 3%, ratings A, hotspots revisados; fudge < 20 líneas nuevas).
- `sonar.qualitygate.wait=true` (timeout 300 s) → falla el pipeline si el gate falla; política gradual informativo → bloqueante tras ≥ 1 ciclo.
- Salida: estado del gate (alert_status) como evidencia → Stage 9.
- Limpiar depcheck (jobs + agregador + verdict script) por ser "quitado del box → Stage 2 (knip)".

## Capabilities

### New Capabilities

- `ci-stage4-sonar-quality-gate`: análisis SonarQube único en Stage 4 (Grupo B).

## Impact

- Nuevos jobs en Stage 4 (QUALITY).
- Enmienda a `config-correctness` (advisory → wait=true bloqueante, sustituyendo el mecanismo completo).
- Enmienda a `ci-prebuild-substage-structure` (depcheck fuera de `postbuild-analysis-complete.needs` + escenarios actualizados).
- Limpieza de depcheck (jobs + agregador + verdict script).
- No afecta producción.

## Dependencias

- `db-contract-testing-update` (artefacto de cobertura de integración).
- `ci-test-evidence` (convención de evidencia).
- `ci-stage4-wiring-conventions` (convenciones de wiring/activación por referencia).
