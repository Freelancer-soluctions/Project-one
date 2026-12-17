# Design - ci-stage8-autoscaling-validation

## Decisiones

- **Condicional**: solo si producción tiene HPA. HPA staging idéntico a producción, con `behavior` explícito.
- **Mide**: decisión de escalar → réplicas Ready (nodo/imagen/readiness) → p95 recuperado; scale-in tras bajar la carga.
- **Si staging no escala nodos como producción**: registrar "nivel nodo NO validado".

## ADR/RFC

- ADR: Auto-scaling validation (caja Stage 8).

## Agregador

- Registrado en `stage8-performance` con authorized conditional skip (N/A si no hay HPA).

## Veredicto

- **Bloqueante cuando aplica** (con authorized conditional skip en aggregator).
