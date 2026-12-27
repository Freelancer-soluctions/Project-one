# Spec Delta: ci-unit-test-flaky-detection

## Purpose

Implementar detección cross-run de tests flaky (mismo SHA, outcomes flippantes) con auto-quarantine por failure-rate policy, extendiendo flaky-metric.mjs.

## ADDED Requirements

### Requirement: Cross-run flaky detection

El sistema SHALL detectar tests flaky comparando outcomes del mismo test en múltiples runs sobre el mismo commit SHA.

#### Scenario: Flaky test detected

- **WHEN** un test tiene outcomes diferentes (pass/fail) en 2+ runs del mismo commit SHA
- **THEN** el test SHALL marcarse como flaky y agregarse a la quarantine
- **Test:** Integration

#### Scenario: Stable test not flagged

- **WHEN** un test tiene el mismo outcome en todos los runs del mismo commit SHA
- **THEN** el test SHALL NO marcarse como flaky
- **Test:** Integration

#### Scenario: Insufficient runs

- **WHEN** un test tiene menos de 2 runs en el mismo commit SHA
- **THEN** el test SHALL NO marcarse como flaky (datos insuficientes)
- **Test:** Integration

### Requirement: Flaky detection evidence and bot-generated PR

El sistema SHALL detectar tests flaky y generar un PR (bot) con la evidencia, pero la entrada/remoción en .github/flaky-quarantine.yml SHALL requerir merge humano (alineado con ci-flaky-quarantine: "no workflow SHALL create, modify or remove entries automatically").

#### Scenario: Flaky evidence PR generated

- **WHEN** un test tiene pass-rate <95% en >=10 runs en 14 dias (criterio existente de ci-flaky-quarantine)
- **THEN** el sistema SHALL generar un PR (bot) con la evidencia y la propuesta de quarantine, pero NO modificar .github/flaky-quarantine.yml automáticamente
- **Test:** Integration

#### Scenario: Protected path guard

- **WHEN** un test flaky está en un protected path (auth, pagos, migraciones DB, contract tests, security gates)
- **THEN** el sistema SHALL NO proponer quarantine para ese test (alineado con ci-flaky-quarantine protected paths)
- **Test:** Integration

#### Scenario: Auto-move to Fixed proposed

- **WHEN** un test quarantinado pasa en N runs consecutivos (N configurable, default 5)
- **THEN** el sistema SHALL generar un PR (bot) proponiendo la remoción, pero NO remover automáticamente
- **Test:** Integration

### Requirement: Flaky report in CI

El pipeline CI SHALL generar un reporte de tests flaky detectados en cada run.

#### Scenario: Report generation

- **WHEN** el pipeline de unit tests se ejecuta
- **THEN** un reporte de tests flaky SHALL generarse y subirse como artifact
- **Test:** Integration
