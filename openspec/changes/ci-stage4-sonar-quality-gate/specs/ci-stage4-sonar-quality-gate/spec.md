## Purpose

Análisis SonarQube único en Stage 4 (Grupo B): combina cobertura unitaria (Stage 2) + integración, gate "Sonar way" sobre código nuevo, `sonar.qualitygate.wait=true`.

## ADDED Requirements

### Requirement: Un solo análisis por proyecto por PR/commit

El pipeline SHALL ejecutar un solo análisis de SonarQube por proyecto (client/server) por PR/commit en Stage 4, combinando la cobertura unitaria (artifact de Stage 2) y la de integración (solo server) en un único lcov antes del scan, sin duplicar el de Stage 2.

#### Scenario: Un solo análisis por proyecto

- **WHEN** se ejecuta el job Sonar en Stage 4
- **THEN** se combinan ambos lcov en uno solo (`sonar.javascript.lcov.reportPaths`)
- **AND** no se duplica el análisis de Stage 2
- **AND** se ejecuta 1 scan por proyecto (client, server)

### Requirement: Entrada de cobertura combinada

El job SHALL consumir el artifact de cobertura unitaria de Stage 2 + el de integración (producido por db-contract-testing-update) y combinarlos en un único lcov.

#### Scenario: Cobertura combinada

- **WHEN** el scan se ejecuta
- **THEN** `sonar.javascript.lcov.reportPaths` apunta al lcov combinado

### Requirement: Configuración de Sonar

El job SHALL usar `fetch-depth: 0`, `sonar.scm.revision` y `sonar.qualitygate.wait=true` (timeout 300 s).

#### Scenario: Configuración

- **WHEN** el job se ejecuta
- **THEN** usa fetch-depth: 0, sonar.scm.revision y qualitygate.wait=true

### Requirement: Métricas y gate Sonar way

El gate SHALL medir complejidad ciclomática/cognitiva, duplicación y mantenibilidad (deuda), con gate "Sonar way" sobre código nuevo (cobertura ≥ 80%, duplicación ≤ 3%, ratings A, hotspots revisados; fudge < 20 líneas nuevas).

#### Scenario: Gate Sonar way

- **WHEN** el gate se evalúa
- **THEN** aplica las condiciones de Sonar way sobre código nuevo

### Requirement: Evidencia del gate

El estado del gate (alert_status) SHALL publicarse como evidencia para Stage 9, con `if: always()` y retención ≤400 días, con naming por job (`evidence-client-sonarqube-<run_id>`, `evidence-server-sonarqube-<run_id>`).

#### Scenario: Evidencia

- **WHEN** el job finaliza
- **THEN** se sube `evidence-client-sonarqube-<run_id>` / `evidence-server-sonarqube-<run_id>` con alert_status

### Requirement: Limpieza de depcheck

El change SHALL limpiar los jobs depcheck (Stage 2 cubre con knip).

#### Scenario: Limpieza

- **WHEN** el change se implementa
- **THEN** se eliminan client-depcheck/server-depcheck de ci.yml y del agregador
