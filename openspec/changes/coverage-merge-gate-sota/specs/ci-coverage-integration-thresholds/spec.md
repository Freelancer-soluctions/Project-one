# Spec Delta

## ADDED Requirements

### Requirement: Cobertura advisory de tests estrechos

Los tests estrechos (narrow, `vitest.narrow.config.ts`, actualmente sin cobertura: `reporters: ['default']` y script sin `--coverage`) SHALL producir un reporte de cobertura advisory: el script `test:integration:narrow` SHALL ejecutarse con cobertura habilitada (reporters `json-summary`/`lcov` hacia un `reportsDirectory` propio, p. ej. `tests/coverage-narrow/`, para no pisar `tests/coverage/` ni `tests/coverage-integration/`), el resultado SHALL subirse como artifact (`coverage-narrow-server`, `if: always()`, retención ≥ 14 días) y SHALL publicarse en el job step summary — sin bloquear el merge gate (advisory en esta fase). El propósito es evidenciar qué ramas de DAO se ejercitan contra una restricción real de BD (FK, unique, cascade) que los mocks de unit no pueden verificar; la promoción a bloqueante es un follow-up separado con su propia medición y thresholds conservadores.

#### Scenario: Narrow produce y publica cobertura

- **WHEN** corre `test:integration:narrow` con cobertura habilitada
- **THEN** existe el artifact `coverage-narrow-server` con su `coverage-summary.json` y el step summary muestra los totales con etiqueta "advisory"
- **Test:** Integration

#### Scenario: Narrow nunca bloquea el gate

- **WHEN** la cobertura narrow queda por debajo de cualquier umbral
- **THEN** el job no falla por ello (advisory): solo se publica el dato
- **Test:** Integration

#### Scenario: Directorios de coverage no se pisan entre tipos

- **WHEN** narrow, unit e integración generan cobertura en el mismo workspace
- **THEN** cada tipo escribe en su propio `reportsDirectory` (`tests/coverage/`, `tests/coverage-integration/`, `tests/coverage-narrow/`) y un tipo no sobreescribe el summary de otro
- **Test:** Integration
