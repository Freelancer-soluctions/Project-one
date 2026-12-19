# Design - cd-stage11-synthetic-activation

## Decisiones

- **Activación**: descomentar cron en synthetic-monitoring.yml (ya aplicado) y setear vars.SYNTHETIC_MONITORING_ENABLED=true.
- **Cadencia**: cada 6 h (~600 min/mes, ~5 min/corrida).
- **Checkly Hobby**: no para producción (términos no cubren plan gratuito).
- **Dueño**: Stage 11 (línea Stage 10 → comentario # MOVIDO a Stage 11).

## ADR/RFC

- ADR: Synthetic Monitoring activation (caja Stage 11 item 2).

## Veredicto

- **Bloqueante para la activación** (presupuesto: 600 min/mes, contar en budget cross-stage).
