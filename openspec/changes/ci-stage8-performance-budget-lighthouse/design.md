# Design - ci-stage8-performance-budget-lighthouse

## Decisiones

- **Condicional**: solo frontend. Assert por métrica, mediana de 3-5 runs, upload a filesystem, categoría a11y off, no score gate inicial.
- **Warn** hasta medir dispersión (3 ejecuciones repetidas del mismo build), luego blocking.

## ADR/RFC

- ADR: Performance budget Lighthouse (caja Stage 8, movido desde Stage 7 QUALITY).

## Veredicto

- **Advisory inicial** (warn hasta medir dispersión); blocking tras medir dispersión.
