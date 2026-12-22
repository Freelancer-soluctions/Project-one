# Design - ci-stage8-stress-breakpoint

## Decisiones

- **Stress**: carga > promedio, 5-60 min; criterio: sobrevive y se recupera.
- **Programado/manual** (no por merge). Capacidad (breakpoint): solo workflow_dispatch, sin gate.

## ADR/RFC

- ADR: Stress testing informativo (caja Stage 8).

## Veredicto

- **Advisory por diseño** (no stable pass/fail for capacity discovery). Justificación: capacidad/breakpoint discovery no tiene pass/fail estable; bloquear produciría falsos rojos.
