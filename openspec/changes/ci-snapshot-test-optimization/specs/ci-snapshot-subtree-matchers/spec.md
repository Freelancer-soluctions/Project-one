# Spec Delta: ci-snapshot-subtree-matchers

## Purpose

Implementar subtree custom matchers (Snapshots composable) para matchers de dominio (e.g., snapshot only <table> subtree), alimentando la deuda de remediation de oversized snapshots.

## ADDED Requirements

### Requirement: Subtree snapshot matcher

El proyecto SHALL declarar un custom matcher que capture solo un subárbol del DOM (e.g., table subtree) en lugar del container completo.

#### Scenario: Subtree snapshot

- **WHEN** un test usa el subtree matcher
- **THEN** el snapshot SHALL contener solo el subárbol especificado (no el container completo)
- **Test:** Unit

#### Scenario: Missing table or selector fails clearly

- **WHEN** el elemento recibido no contiene `<table>` o el selector no existe dentro de la tabla
- **THEN** el matcher SHALL fallar con un mensaje que nombra la tabla o el selector faltante
- **Test:** Unit

#### Scenario: F2 entries stay under the size threshold

- **WHEN** los 20 tests F2 usan `toMatchTableSnapshot` con selector de celda/cabecera dentro de `<table>`
- **THEN** todas las entries `.snap` SHALL quedar ≤50 líneas y el gate `client-snapshot-size` SHALL pasar
- **Test:** Integration
