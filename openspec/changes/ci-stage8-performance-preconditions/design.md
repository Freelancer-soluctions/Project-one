# Design - ci-stage8-performance-preconditions

## Decisiones

- **Orden**: Stage 8 solo después de Stage 7 (concurrency group staging).
- **Paridad**: documentada; si difiere → resultados comparativos, no capacidad.
- **Registry**: digest/commit/runner/fecha como tags k6.
- **CPU k6**: ≤80% (runner hosted).
- **AWS**: tráfico legítimo y moderado; EKS confirmación escrita; terceros en stub; datos sembrados/limpiados.
- **Agregador**: este change crea los modos `stage8-performance` y `stage8-complete` en `scripts/ci/stage-aggregator-verdict.mjs` (actualmente ausentes), con conditional-skip authorization para jobs condicionales (lighthouse, autoscaling).

## Alternativas consideradas

- Crear los modos en un change separado: descartado (el primer change del stage debe ser el dueño, patrón de stage7).

## ADR/RFC

- ADR: Stage 8 preconditions (caja Stage 8, bloque PERFORMANCE precondiciones).

## Threat model

- N/A (no toca auth/data; solo configuración de pipeline y documentación).

## Veredicto

- **Bloqueante** (fundación del stage).
