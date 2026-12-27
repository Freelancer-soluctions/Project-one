# ci-a11y-gate Specification

## Purpose

Gate de accesibilidad (WCAG 2.1 AA, axe-core) del frontend en Stage 4 (POST-BUILD), con tags verificados y artifact de
violaciones; manual + WCAG 2.2 → Stage 7.

## Requirements

### Requirement: Accesibilidad en Stage 4

El pipeline SHALL ejecutar un scan de accesibilidad (axe-core vía `@axe-core/playwright`) sobre el frontend construido
en Stage 4, solo para el frontend.

#### Scenario: Ejecución

- **WHEN** el Stage 4 se ejecuta en un PR que toca el frontend
- **THEN** se ejecuta el scan de a11y sobre el build del Stage 3
- **AND** se usan las tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`

### Requirement: WCAG 2.1 AA como gate

El scan SHALL usar WCAG 2.1 AA como gate (0 violaciones críticas).

#### Scenario: Gate

- **WHEN** el scan detecta violaciones críticas de WCAG 2.1 AA
- **THEN** el job falla

### Requirement: WCAG 2.2 → Stage 7 (manual)

Los criterios nuevos de WCAG 2.2 (solo 1 regla automática en axe, deshabilitada por defecto) SHALL validarse en Stage 7
(manual + axe).

#### Scenario: Criterios 2.2

- **WHEN** se evalúa WCAG 2.2
- **THEN** la validación automática cubre solo `target-size` (2.5.8)
- **AND** el resto de criterios nuevos se valida manualmente en Stage 7

### Requirement: Artifact de violaciones en fallo

En fallo, SHALL subirse un artifact con las violaciones para triage.

#### Scenario: Artifact

- **WHEN** el scan falla
- **THEN** se sube un artifact con las violaciones para debugging/triage

### Requirement: Activación blocking con baseline-ratchet

El gate SHALL ser blocking desde el día 1 usando baseline-ratchet (commitear `a11y-baseline.json` con violaciones
conocidas; falla si aparecen NUEVAS violaciones). Graduación: 0 violaciones críticas en ≥5 runs → quitar ratchet.
Las entradas del baseline SHOULD incluir `expires` y `owner` (caducidad ≤90 días) cuando el script lo soporte.

#### Scenario: Baseline-ratchet

- **WHEN** el gate se ejecuta
- **THEN** compara contra `a11y-baseline.json`
- **AND** falla solo si hay violaciones nuevas (no las conocidas)

#### Scenario: Graduación

- **WHEN** se alcanzan 0 violaciones críticas en ≥5 runs consecutivos
- **THEN** se quita el ratchet y el gate queda blocking puro (sin baseline)

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
JSON de violaciones, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-a11y-gate-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
