# Spec Delta: ci-dag-cancel-semantics

## Purpose

Clasificar y hardenar la semántica de cancelación de los 10 aggregators del pipeline CI para que no pasen en verde cuando un run es cancelado manualmente.

## ADDED Requirements

### Requirement: Aggregator cancel-semantics classification

Cada aggregator del pipeline SHALL clasificarse como "gate" (debe morir con el run) o "evidence" (debe completarse para dejar rastro).

#### Scenario: Gate aggregator on cancel

- **WHEN** un run es cancelado manualmente y un aggregator clasificado como gate está en ejecución
- **THEN** el aggregator SHALL no ejecutarse (status skipped en GitHub Actions)
- **Test:** Integration

#### Scenario: Evidence aggregator on cancel

- **WHEN** un run es cancelado manualmente y un aggregator clasificado como evidence está en ejecución
- **THEN** el aggregator SHALL completarse para dejar rastro del estado parcial del pipeline
- **Test:** Integration

#### Scenario: Gate aggregator runs normally

- **WHEN** un run NO es cancelado y un aggregator clasificado como gate está en ejecución
- **THEN** el aggregator SHALL evaluar normalmente y reportar el veredicto correspondiente
- **Test:** Integration

### Requirement: Gate aggregators use !cancelled() guard

Los aggregators clasificados como gate SHALL usar `if: !cancelled() && always()` en lugar de `if: always()` bare.

#### Scenario: Gate aggregator condition

- **WHEN** se define un aggregator clasificado como gate en ci.yml
- **THEN** su condición SHALL ser `if: !cancelled() && always()` para que no continúe en cancelación
- **Test:** Integration

#### Scenario: Evidence aggregator condition

- **WHEN** se define un aggregator clasificado como evidence en ci.yml
- **THEN** su condición SHALL ser `if: always()` bare para que complete y deje rastro
- **Test:** Integration

#### Scenario: Gate aggregator with bare always() is flagged

- **WHEN** un aggregator clasificado como gate usa `if: always()` bare sin `!cancelled()`
- **THEN** el structural test SHALL detectar la violación y fallar
- **Test:** Unit

### Requirement: Cancel-semantics audit documentation

Cada aggregator SHALL tener documentado su clasificación (gate o evidence) y la razón de la clasificación.

#### Scenario: Audit trail

- **WHEN** se revisa un aggregator en ci.yml
- **THEN** SHALL existir un comentario que indique su clasificación y la razón
- **Test:** Integration
