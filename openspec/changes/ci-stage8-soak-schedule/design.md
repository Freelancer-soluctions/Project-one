# Design - ci-stage8-soak-schedule

## Decisiones

- **Cadencia**: semanal/mensual o pre-release, ≤6 h por job (típico 2-8 h).
- **Gate**: pendiente de memoria (working set) tras calentamiento; derivas de p95/error.
- **Evidencia vigente**: Stage 9 exige un soak reciente de la misma línea de versión.

## ADR/RFC

- ADR: Soak testing (caja Stage 8).

## Agregador

- Registrado en `stage8-performance`.

## Veredicto

- **Bloqueante** (presencia de evidencia + job); thresholds advisory time-boxed hasta derivar working-set.
