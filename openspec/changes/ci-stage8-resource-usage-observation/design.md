# Design - ci-stage8-resource-usage-observation

## Decisiones

- **Mínimo**: CPU/memoria por pod (metrics-server) muestreada durante las corridas → artifact.
- **I/O, pools, FDs**: solo si staging tiene Prometheus; si no, "no disponible".

## ADR/RFC

- ADR: Resource usage observation (caja Stage 8).

## Veredicto

- **Advisory por diseño** (observación pura; Prometheus condicional; sin threshold definido). Promover solo si se acuerda un threshold.
