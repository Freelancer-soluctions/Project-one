# Design - ci-stage8-spike-test-gate

## Decisiones

- **Duración**: ~7 min. Línea base → ráfaga corta → ventana de recuperación.
- **Criterio**: p95 y error vuelven a la banda de la línea base (±10% = heurística k6, calibrar).

## ADR/RFC

- ADR: Spike testing gate por release candidate (caja Stage 8).

## Agregador

- Registrado en `stage8-performance`.

## Veredicto

- **Bloqueante**.
