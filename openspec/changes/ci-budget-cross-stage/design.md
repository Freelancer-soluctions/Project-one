# Design - ci-budget-cross-stage

## Decisiones

- **Extender** ci-budget-guard.mjs (Stage 7, default 35 min) para contabilizar Stage 8/11 (soak, synthetic, Prowler, rescan, mutation).
- **Fail** si cross-stage total excede el límite.
- **Naming**: sin segmento stage<NN> por ser cross-stage (excepción documentada).

## ADR/RFC

- ADR: Presupuesto de minutos cross-stage (caja pendientes fuera de stages).

## Veredicto

- **Bloqueante** (guard).
