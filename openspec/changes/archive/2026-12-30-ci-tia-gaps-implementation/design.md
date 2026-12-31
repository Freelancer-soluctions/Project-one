# Design

## Context

TIA en Project One es enterprise-grade en seguridad pero tiene 10 gaps de precisión y medición. El usuario ha decidido que no se diferirá más — todo se implementa ahora. Los gaps son: F1 (recordDependencies), F2 (coverage-map wiring), F3 (trend), F4 (miss-detection), F5 (forceRerunTriggers), F6 (adaptive sharding), F7 (quarantine filter), F8 (shared packages), F9 (integration/narrow/E2E TIA), F10 (ML evaluation, no adoptar).

## Goals / Non-Goals

**Goals:**

- Implementar los 10 gaps F1-F10 en un solo change
- Persistir mapping runtime (F1)
- Wire coverage-map en selección (F2)
- Track TIA effectiveness (F3)
- Detect misses (F4)
- Mitigar blind spots de --changed (F5)
- Adaptive sharding (F6)
- Filtrar quarantine (F7)
- Pre-add shared packages (F8)
- TIA para integration/narrow/E2E (F9)
- Documentar no-adopción de ML (F10)

**Non-Goals:**

- NO adoptar ML-based selection (Launchable/Meta PTS)
- NO crear custom dependency graph (Vitest's --changed es transitivo y suficiente)
- NO cambiar la arquitectura de TIA (fail-open, two-phase, zero-test guard se mantienen)

## Decisions

### D1: recordDependencies (F1)

**Decisión:** Agregar `experimental: { recordDependencies: true }` a ambos configs. Cachear `dependencies.json` entre runs via `actions/cache`.

### D2: Coverage-map wiring (F2)

**Decisión:** Extender phase 1 de tia-select.mjs para incluir (c) dependencies-selected como tercer miembro del union. El mapping real viene de dependencies.json (F1), no del flat coverage-map.json. Fallback a (a)+(b) si dependencies.json missing.

### D3: TIA effectiveness trend (F3)

**Decisión:** Crear `scripts/ci/tia-trend.mjs` que append a `reports/tia-trend.jsonl`. Subir como artifact (retention 90d). Modo `--report` para render.

### D4: Miss-detection loop (F4)

**Decisión:** En nightly, comparar failed tests vs. would-be selection. Reportar misses con `::error::`. Advisory (no bloquea nightly).

### D5: forceRerunTriggers (F5)

**Decisión:** Agregar `forceRerunTriggers` con patrones de prisma/fixtures a ambos configs. Mirror del shared-path logic.

### D6: Adaptive sharding (F6)

**Decisión:** `min(maxShards, ceil(selectedFiles / perShardBudget))`. Solo activar cuando TIA blocking y N>1.

### D7: Quarantine filter (F7)

**Decisión:** Filtrar injectedFiles contra quarantine globs antes de escribir tia-selection.json. Log count filtrado.

### D8: Shared packages (F8)

**Decisión:** Pre-add `packages/**` a shared filter en repo-discovery. Latente (activa cuando se crea shared package).

### D9: Integration/narrow/E2E TIA (F9)

**Decisión:** Reutilizar tia-select.mjs para integration/narrow/E2E. Narrow TIA condicional (≥8 archivos).

### D10: ML evaluation (F10)

**Decisión:** Documentar no-adopción. Revisit si selection ratio supera 70% en 3 corridas consecutivas (medido via tia-trend.jsonl).

## Risks / Trade-offs

- `experimental.recordDependencies` es experimental — puede cambiar. Mitigación: documentar como experimental, monitorear.
- Coverage-map wiring requiere mapping test→source (actualmente flat arrays). Mitigación: usar dependencies.json de F1 como fuente.
- Miss-detection puede generar falsos positivos. Mitigación: advisory (no bloquea).
- Adaptive sharding solo importa con N>1. Mitigación: implementar pero no activar hasta shards > 1.

## Migration Plan

1. F1: recordDependencies (S)
2. F5: forceRerunTriggers (S)
3. F3: TIA trend (S/M)
4. F2: Coverage-map wiring (M)
5. F4: Miss-detection (M)
6. F7: Quarantine filter (S)
7. F8: Shared packages (S)
8. F6: Adaptive sharding (M)
9. F9: Integration/narrow/E2E TIA (M)
10. F10: ML evaluation (S)

No DB changes. No breaking changes. Config + script + CI changes.
