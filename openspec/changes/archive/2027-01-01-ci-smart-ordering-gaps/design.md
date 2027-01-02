# Design

## Context

Smart test ordering en Project One es comprehensive pero tiene 6 gaps accionables (A-F) y 1 gap de documentación (G). El usuario ha decidido que no se diferirá más. Los gaps son: (A) duration tie-break perdido, (B) single-seed audit sin confirmation rerun, (C) TTFF/hit-rate no persistido, (D) `--last-failed` no usado, (E) failure counts planos, (F) shard × ordering precedence no documentada, (G) framework limits documentation.

## Goals / Non-Goals

**Goals:**

- Agregar duration tie-break al sequencer (A)
- Multi-seed audit + confirmation rerun (B)
- Persistir TTFF/hit-rate trend (C)
- Exponer `--last-failed` para loop local (D)
- Recency weighting en failure counts (E)
- Documentar shard × ordering precedence (F)
- Documentar framework limits y non-goals (G)

**Non-Goals:**

- NO implementar ML-based test ordering (Launchable/Meta PTS)
- NO implementar per-test ordering (framework limitation)
- NO implementar mutation × ordering (no Stryker hook)
- NO implementar cross-workspace ordering (parallel jobs)

## Decisions

### D1: Duration tie-break (A)

**Decisión:** Agregar dimensión de duración al sequencer (más largo primero) y registrar `duration` en tia-history. Sin historial, mantener `orderSpecs` con el tier degradado (flaky/quarantine) y usar duración de `super.sort()` como tie-break adicional. NO delegar enteramente a `super.sort()` porque perdería el tier degradado.

### D2: Multi-seed audit (B)

**Decisión:** Fanout de 3 seeds en order-dependence-audit.yml + re-run del mismo seed para distinguir flaky vs order-dependent.

### D3: TTFF trend (C)

**Decisión:** Append de métricas a `reports/ttff-trend.jsonl` + modo `--report` en ttff-metric.mjs. Cross-run persistence: restaurar `ttff-trend.jsonl` del artifact anterior (patrón ci.yml:824-828 y coverage-mutation-nightly.yml:216-224) antes de append, y subir el actualizado.

### D4: --last-failed (D)

**Decisión:** Agregar npm script `test:last-failed` en ambos workspaces con `--passWithNoTests`.

### D5: Recency weighting (E)

**Decisión:** Peso temporal en failure counts: `weight = failures * (index+1)/runs.length`. Actualizar spec de "plain failure-count" a "recency-weighted".

### D6: Shard precedence (F)

**Decisión:** ADR documentando que fail-first aplica within-shard, shard assignment es hash-based hasta que sharding se active.

### D7: Framework limits (G)

**Decisión:** Documentar que per-test ordering, ML ordering, mutation×ordering y cross-workspace ordering son framework limits o non-goals.

## Risks / Trade-offs

- Duration tie-break puede cambiar el orden esperado en tests existentes. Mitigación: verificar con shuffle audit.
- Multi-seed audit aumenta tiempo de CI (3×). Mitigación: solo en nightly (ya es semanal).
- Recency weighting cambia el contrato del spec. Mitigación: actualizar spec.
- `--last-failed` requiere results cache. Mitigación: documentar que es opt-in.

## Migration Plan

1. Duration tie-break (A) — S-M
2. Multi-seed audit (B) — S-M
3. TTFF trend (C) — S
4. `--last-failed` (D) — S
5. Recency weighting (E) — S
6. Shard precedence ADR (F) — S
7. Framework limits docs (G) — S

No DB changes. No breaking changes. Config + script + workflow + docs changes.
