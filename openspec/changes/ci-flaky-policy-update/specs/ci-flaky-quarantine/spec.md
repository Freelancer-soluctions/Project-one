## Purpose

Actualización de la política de flaky tests para alinearla con §23.3 (95% pass-rate, protected paths, caducidad ≤3 meses).

## ADDED Requirements

### Requirement: Pass-rate threshold

El umbral de flaky SHALL alinearse a 95% pass-rate (≈10% failure-rate, BuildPulse) o justificar desviación con datos propios.

#### Scenario: Threshold

- **WHEN** se evalúa un test flaky
- **THEN** el umbral aplicado es 95% pass-rate (o justificación documentada)

### Requirement: Protected paths

Los security gates y contract tests NO se cuarentenan (protected paths: auth, pagos, migraciones DB, contract tests, security gates). SHALL aplicar.

#### Scenario: Protected

- **WHEN** un test pertenece a un protected path
- **THEN** no se cuarentena

### Requirement: Caducidad y exit

La cuarentena SHALL tener caducidad ≤3 meses y salida = fix/remove/bajar de nivel, sin auto-restore a los 7 días; restauración con verificación humana.

#### Scenario: Expiry

- **WHEN** expira la cuarentena
- **THEN** se requiere verificación humana para restaurar
