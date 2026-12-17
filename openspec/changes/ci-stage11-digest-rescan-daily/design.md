# Design - ci-stage11-digest-rescan-daily

## Decisiones

- **Cron**: diario (~5 min/día ≈150 min/mes).
- **Tool**: Trivy (HIGH/CRITICAL, blocking).
- **Workflow**: trivy-digest-daily.yml (ya creado, action pinned).
- **Presupuesto**: contar en ci-budget-cross-stage.

## ADR/RFC

- ADR: Rescan diario de digests con Trivy (caja Stage 11 item 8).

## Veredicto

- **Bloqueante** (mismo posture que Trivy gate).
