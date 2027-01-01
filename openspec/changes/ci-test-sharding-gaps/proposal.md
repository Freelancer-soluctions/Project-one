# Proposal

## Why

Test sharding en Project One tiene specs comprehensive pero sharding está dormant (N=1, no matrix). El researcher identificó 7 gaps accionables (F1-F7) + 1 gap de reconciliación (spec vs impl). El usuario ha decidido que **no se diferirá más** — todos los gaps deben implementarse ahora. Los gaps son: (F1) client blob path mismatch con Vitest 5 defaults (posiblemente roto ahora), (F2) shard assignment count-based no duration-based, (F3) adaptive sizing existe pero no wired, (F4) per-shard artifact naming gaps (immutable collisions), (F5) TIA selection redundante en cada shard leg, (F6) no completeness check, (F7) balance observability unimplemented, (F8) spec vs impl bridge job reconciliation.

## What Changes

- **Blob path fix (F1)**: Verificar en CI logs y corregir client blob path para que coincida con Vitest 5 defaults (`.vitest/blob/`) o usar path explícito (`.vitest-reports/blob.json` como server).
- **Bridge job reconciliation (F8)**: Reconciliar spec `ci-test-sharding` (requiere fixed-name bridge job `test-unit-client-merge`) con impl (merge folded into `client-coverage`). Decidir: rename requirement o add job.
- **Per-shard artifact naming (F4)**: Suffix all artifacts (`flaky-evidence-*`, `tia-history-*`) with shard index. Implement JUnit merge (one check per workspace).
- **Duration-based balancing (F2)**: Evaluar `vitest-shard-balancer` o esperar Vitest#9184. Documentar decisión.
- **Adaptive sizing (F3)**: Wire `shard-plan.mjs` en test-discovery. Usar duration-target mode.
- **Selection centralization (F5)**: Resolver scope+selection en test-discovery, emitir selected-file list. Derivar shard count.
- **Completeness check (F6)**: Post-merge assert union completeness.
- **Balance observability (F7)**: Per-shard durations, max/min ratio, straggler share, billed-minutes.

## Capabilities

### New Capabilities

- `sharding-blob-path-fix`: Corregir client blob path para Vitest 5.
- `sharding-bridge-reconciliation`: Reconciliar spec vs impl bridge job.
- `sharding-artifact-naming`: Per-shard artifact naming para todos los artifacts.
- `sharding-duration-balancing`: Duration-based balancing (evaluar vitest-shard-balancer).
- `sharding-adaptive-sizing`: Wire adaptive sizing en test-discovery.
- `sharding-selection-centralization`: Resolver selection una vez, centralmente.
- `sharding-completeness-check`: Post-merge completeness verification.
- `sharding-balance-observability`: Per-shard balance metrics.

### Modified Capabilities

- `ci-test-sharding`: bridge job reconciliation (rename requirement to reflect folded merge), per-shard artifact naming
- `tia-adaptive-sharding`: adaptive sizing wired (currently spec-only)

## Impact

- `.github/workflows/ci.yml` — blob path fix, artifact naming, bridge job, adaptive sizing, completeness check, balance metrics
- `apps/client/package.json` — blob output path (si se elige path explícito)
- `scripts/ci/shard-plan.mjs` — ya existe, necesita wiring
- `docs/learning/test-sharding.md` — actualizar con nuevos patrones

## Non-goals

- NO implementar sharding matrix ahora (dormant by design, suites under 5-8 min threshold).
- NO implementar custom duration sequencer (delegate to Vitest#9184 or vitest-shard-balancer).
- NO cambiar la arquitectura de coverage merge gate.

## Riesgos

- Blob path fix puede romper CI si se elige el path incorrecto. Mitigación: verificar en CI logs primero.
- Bridge job reconciliation puede requerir refactor de client-coverage. Mitigación: decidir rename vs add job antes de implementar.
- Adaptive sizing solo importa con N>1. Mitigación: implementar pero no activar hasta shards > 1.
- Duration balancing requiere renegotiar ownership boundary (sequence.sequencer). Mitigación: documentar como decisión del enabling change.

## Dependencias

- `ci-coverage-include-universe` (P1) — debe implementarse primero.
- `ci-test-sharding` (spec) — infraestructura base de sharding.
- `test-sharding-safety-gates` (spec) — safety gates.
- `ci-tia-gaps-implementation` (P1-P3) — TIA integration.
- `coverage-merge-gate` (spec) — merge gate prerequisite.
