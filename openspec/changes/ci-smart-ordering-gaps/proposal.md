# Proposal

## Why

Smart test ordering en Project One es comprehensive (fail-first sequencer, flaky-aware degradation, shuffle con seed, TTFF metric, opt-out, graceful degradation) pero tiene 6 gaps accionables (A-F) y 1 gap de documentación (G) identificados por el researcher. El usuario ha decidido que **no se diferirá más** — todos los gaps deben implementarse ahora. Los gaps son: (A) duration tie-break perdido vs. defaults de Jest/Vitest, (B) single-seed audit sin confirmation rerun, (C) TTFF/hit-rate no persistido (sin tendencia), (D) `--last-failed` no usado para loop local, (E) failure counts planos sin peso temporal, (F) shard × ordering precedence no documentada, (G) per-test/ML/mutation/cross-workspace ordering (framework limits o non-goals, solo documentación).

## What Changes

- **Duration tie-break (A)**: Agregar dimensión de duración al sequencer (más largo primero) y registrar `duration` en tia-history. Sin historial, delegar a `super.sort()` (BaseSequencer incluye duración).
- **Multi-seed audit + confirmation rerun (B)**: Fanout de seeds en order-dependence-audit.yml (3 seeds) + re-run del mismo seed para distinguir flaky vs order-dependent.
- **TTFF/hit-rate trend (C)**: Append de métricas de ordenamiento a `reports/ttff-trend.jsonl` + modo `--report` para render.
- **`--last-failed` para loop local (D)**: Agregar npm script `test:last-failed` en ambos workspaces.
- **Recency weighting (E)**: Peso temporal en failure counts (más reciente pesa más).
- **Shard × ordering precedence (F)**: Documentar ADR sobre precedencia ordering vs sharding.
- **Framework limits documentation (G)**: Documentar que per-test ordering, ML ordering, mutation×ordering y cross-workspace ordering son framework limits o non-goals.

## Capabilities

### New Capabilities

- `smart-ordering-duration`: duration tie-break en sequencer + registro de duration en tia-history.
- `smart-ordering-seed-coverage`: multi-seed audit + confirmation rerun.
- `smart-ordering-trend`: TTFF/hit-rate trend persistido + report.
- `smart-ordering-last-failed`: `--last-failed` para loop local.
- `smart-ordering-recency`: peso temporal en failure counts.
- `smart-ordering-shard-precedence`: ADR sobre shard × ordering.
- `smart-ordering-framework-limits`: documentación de limits y non-goals.

### Modified Capabilities

- `smart-test-ordering`: recency-weighted failure counts, framework limits documentation

## Impact

- `config/vitest/vitest.sequencer.js` — agregar duration tie-break
- `scripts/ci/tia-history.mjs` — agregar campo `duration` al formato de almacenamiento
- `scripts/ci/ttff-metric.mjs` — agregar modo `--append` y `--report`
- `.github/workflows/order-dependence-audit.yml` — multi-seed matrix + confirmation rerun
- `apps/client/package.json` — agregar `test:last-failed`
- `apps/server/package.json` — agregar `test:last-failed`
- `docs/learning/smart-test-ordering.md` — actualizar con nuevos patrones + limits documentation

## Non-goals

- NO implementar ML-based test ordering (Launchable/Meta PTS) — documentar como non-goal.
- NO implementar per-test ordering (framework limitation — sort() es file-level).
- NO implementar mutation × ordering (Stryker no tiene hook nativo).
- NO implementar cross-workspace ordering (client/server/e2e son jobs paralelos en CI).
- NO cambiar la arquitectura de fail-first (degradación, determinismo, opt-out se mantienen).

## Riesgos

- Duration tie-break puede cambiar el orden esperado en tests existentes. Mitigación: verificar con shuffle audit.
- Multi-seed audit aumenta el tiempo de CI (3×). Mitigación: solo en nightly (ya es semanal).
- Recency weighting cambia el contrato del spec ("plain failure-count ordering"). Mitigación: actualizar spec.
- `--last-failed` requiere results cache. Mitigación: documentar que es opt-in.

## Dependencias

- `tia-hardening` (archivado) — infraestructura base de sequencer e historial.
- `smart-test-ordering` (spec) — spec principal de smart test ordering.
- `smart-test-ordering-ci-verification` (archivado) — TTFF metric, order-dependence audit.
- `ci-test-sharding` (spec) — sharding infrastructure (para F).
