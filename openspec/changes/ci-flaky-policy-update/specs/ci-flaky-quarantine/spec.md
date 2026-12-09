## Purpose

Actualización de la política de flaky tests para alinearla con §23.3 (95% pass-rate, protected paths, caducidad ≤3 meses).

## MODIFIED Requirements

### Requirement: Weekly flaky metric with quarantine threshold

A scheduled weekly workflow SHALL compute the per-test pass rate from the JUnit XML reports published by the test jobs during a trailing 14-day observation window, and SHALL flag as quarantine candidate every test executed in at least 10 runs of that window whose pass rate is below 70% (candidatura por test). El umbral de suite SHALL alinearse a 95% pass-rate (≈10% failure-rate, BuildPulse) o justificar desviación con datos propios.

#### Scenario: Intermittent test is flagged

- **WHEN** a test executed in 12 runs of the observation window failed in 7 of them (pass rate 41.7%)
- **THEN** the weekly report flags it as a quarantine candidate showing its pass rate and run counts
- **AND** the candidate is advisory (it does not block any PR by itself)

#### Scenario: Stable test is not flagged

- **WHEN** a test executed 30 times in the observation window with a 100% pass rate
- **THEN** the weekly report does not flag it

#### Scenario: Insufficient data is reported, not guessed

- **WHEN** a test executed in only 4 runs of the observation window and failed once
- **THEN** it is NOT flagged as a quarantine candidate and the report lists it as "insufficient data"

#### Scenario: Threshold

- **WHEN** se evalúa la suite flaky
- **THEN** el umbral aplicado es 95% pass-rate (o justificación documentada)

## ADDED Requirements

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
