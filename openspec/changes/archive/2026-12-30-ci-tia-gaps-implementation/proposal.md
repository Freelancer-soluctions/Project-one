# Proposal

## Why

TIA en Project One es enterprise-grade en seguridad (fail-open, zero-test guard, quarantine, merge queue full suite, shadow metric, coverage D18, nightly safety net) pero tiene 10 gaps de precisión y medición identificados por el researcher. El usuario ha decidido que **no se diferirá más** — todos los gaps deben implementarse ahora. Este change implementa los 10 gaps (F1-F10) en un solo change.

## What Changes

### P1 (implementar primero)

- **F1: `experimental.recordDependencies`** — persistir mapping runtime (test-to-code) via Vitest 5.1 experimental flag. Cierra "no mapping persistence" gap. Safe-by-construction.
- **F2: Wire coverage-map en tia-select** — usar el mapping de cobertura existente (que se persiste pero no se consume) en phase 1 de tia-select. Cierra "coverage-based TIA" gap.

### P2 (implementar después)

- **F3: TIA effectiveness trend** — append selection ratio/time saved a jsonl. Sin tendencia no se puede probar que TIA ahorra tiempo.
- **F4: Miss-detection loop** — nightly full run vs. would-be selection. Único mecanismo para probar que TIA no pierde regresiones.
- **F5: `forceRerunTriggers` para fixtures** — prisma/fixtures/fs-read files no se detectan. Mitigación local del blind spot de `--changed`.

### P3 (implementar ahora, no diferir)

- **F6: Adaptive shard sizing** — fan-out basado en selection size. Solo importa con TIA blocking y N>1 shards.
- **F7: Quarantine × injection cross-talk** — filtrar inyectados contra quarantine antes de contar. Integridad de métrica.
- **F8: Cross-workspace/shared-package TIA** — pre-add `packages/**` a shared filter. Latente (trigger: crear shared package).
- **F9: Integration/narrow/E2E TIA** — reutilizar tia-select.mjs para integration/narrow/E2E tests.
- **F10: ML-based selection evaluation** — documentar decisión de no-adopción (Launchable/Meta PTS). Opacidad + SaaS conflicts with portable-node-only design.

## Capabilities

### New Capabilities

- `tia-record-dependencies`: persistir mapping runtime via experimental.recordDependencies.
- `tia-coverage-map-wiring`: wire coverage-map en tia-select phase 1.
- `tia-effectiveness-trend`: append selection ratio/time saved a jsonl.
- `tia-miss-detection`: nightly full run vs. would-be selection.
- `tia-forcererun-triggers`: forceRerunTriggers para fixtures/fs-read.
- `tia-adaptive-sharding`: fan-out basado en selection size.
- `tia-quarantine-filter`: filtrar inyectados contra quarantine.
- `tia-shared-packages`: pre-add packages/\*\* a shared filter.
- `tia-integration-e2e`: TIA para integration/narrow/E2E tests.
- `tia-ml-evaluation`: documentar decisión de no-adopción de ML.

### Modified Capabilities

_(ninguna)_

## Impact

- `apps/client/vitest.config.js` — experimental.recordDependencies, forceRerunTriggers
- `apps/server/vitest.config.ts` — experimental.recordDependencies, forceRerunTriggers
- `scripts/ci/tia-select.mjs` — phase 1: add coverage-map as third union member
- `scripts/ci/tia-trend.mjs` — nuevo script para append a jsonl
- `scripts/ci/tia-miss-check.mjs` — nuevo script para miss detection
- `.github/workflows/ci.yml` — TIA effectiveness trend artifact, miss-detection step, adaptive sharding
- `docs/learning/test-impact-analysis.md` — actualizar con nuevos patrones

## Non-goals

- NO adoptar ML-based selection (Launchable/Meta PTS) — documentar decisión de no-adopción.
- NO crear custom dependency graph (Vitest's --changed es transitivo y suficiente).
- NO cambiar la arquitectura de TIA (fail-open, two-phase, zero-test guard se mantienen).

## Riesgos

- `experimental.recordDependencies` es experimental en Vitest 5.1 — puede cambiar en futuras versiones. Mitigación: documentar como experimental, monitorear.
- Coverage-map wiring requiere que el mapping sea test→source (actualmente es flat arrays). Mitigación: usar dependencies.json de F1 como fuente de mapping.
- Miss-detection puede generar falsos positivos si el nightly full run tiene tests que TIA no seleccionaría (porque no están en el diff). Mitigación: comparar solo tests que fallaron en nightly vs. lo que TIA habría seleccionado para el mismo diff.
- Adaptive sharding solo importa con N>1 shards. Mitigación: implementar pero no activar hasta que shards > 1.

## Dependencias

- Ninguna (change independiente, no depende de otros changes activos).
- `ci-test-impact-analysis` (spec) — infraestructura base de TIA.
- `tia-enterprise-gaps` (archivado) — two-phase selector, shadow metric, history recording.
- `local-tia-workflow` (spec) — local TIA.
- `ci-test-sharding` (spec) — sharding infrastructure.
