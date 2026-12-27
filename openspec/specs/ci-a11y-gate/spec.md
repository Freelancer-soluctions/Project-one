# Spec Delta

## MODIFIED Requirements

### Requirement: Activación blocking con baseline-ratchet

El gate SHALL ser blocking desde el día 1 usando baseline-ratchet (commitear `a11y-baseline.json` con violaciones
conocidas; falla si aparecen NUEVAS violaciones). Graduación: 0 violaciones críticas en ≥5 runs → quitar ratchet.
Las entradas del baseline SHOULD incluir `expires` y `owner` (caducidad ≤90 días) cuando el script lo soporte.
Este change extiende el baseline-ratchet a entorno desplegado con roles completos y datos reales
(change `ci-stage7-a11y-audit`).

#### Scenario: Baseline-ratchet

- **WHEN** el gate se ejecuta
- **THEN** compara contra `a11y-baseline.json`
- **AND** falla solo si hay violaciones nuevas (no las conocidas)

#### Scenario: Graduación

- **WHEN** se alcanzan 0 violaciones críticas en ≥5 runs consecutivos
- **THEN** se quita el ratchet y el gate queda blocking puro (sin baseline)

#### Scenario: Stage 4 baseline reused

- **WHEN** the Stage 7 audit runs
- **THEN** it reuses the same baseline-ratchet from Stage 4 (no duplicate baseline)

#### Scenario: Stage 4 axe by PR unchanged

- **WHEN** a PR is opened
- **THEN** Stage 4 axe-core still runs per PR with test data (unchanged by this change)
