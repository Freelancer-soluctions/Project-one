# Design - cd-stage11-dora-export

## Decisiones

- **5 métricas**: change lead time, deployment frequency, failed deployment recovery time, change fail rate, deployment rework rate.
- **Fuente**: dora.dev (verificado). Quitar nota "(AI/ML/LLM only)".
- **Export**: desde deploy history de Stages 7-10.

## ADR/RFC

- ADR: DORA Metrics export (caja Stage 11 item 1).

## Veredicto

- **No bloquea merge** (reporting), pero el job debe ejecutarse y notificar on failure.
