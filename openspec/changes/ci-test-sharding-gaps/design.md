# Design

## Context

Test sharding en Project One tiene specs comprehensive pero sharding está dormant (N=1). El researcher identificó 7 gaps accionables (F1-F7) + 1 reconciliación (F8). El usuario ha decidido que no se diferirá más. Los gaps son: (F1) client blob path mismatch, (F2) duration-based balancing, (F3) adaptive sizing unwired, (F4) per-shard artifact naming, (F5) TIA selection redundante, (F6) completeness check, (F7) balance observability, (F8) spec vs impl bridge job.

## Goals / Non-Goals

**Goals:**

- Corregir client blob path (F1) — posiblemente roto ahora
- Reconciliar spec vs impl bridge job (F8)
- Per-shard artifact naming para todos los artifacts (F4)
- Evaluar duration-based balancing (F2)
- Wire adaptive sizing (F3)
- Centralizar TIA selection (F5)
- Completeness check (F6)
- Balance observability (F7)

**Non-Goals:**

- NO habilitar sharding matrix ahora (dormant by design, suites under 5-8 min threshold)
- NO implementar custom duration sequencer (delegate to Vitest#9184 or vitest-shard-balancer)
- NO cambiar la arquitectura de coverage merge gate

## Decisions

### D1: Blob path fix (F1)

**Decisión:** Verificar en CI logs. Si roto, corregir client blob path para que coincida con Vitest 5 defaults (`.vitest/blob/`) o usar path explícito (`.vitest-reports/blob.json` como server). Mirror server pattern. NOTA: si se usa path explícito, se edita `apps/client/package.json` test scripts, lo cual viola `ci-test-sharding` spec §"Advisory-first rollout" (SHALL NOT edit test scripts). Excepción de ownership: este change es el único autorizado para editar client test scripts para blob path. Alternativa: pasar `--outputFile.blob` via CI argv (no edita package.json).

### D2: Bridge job reconciliation (F8)

**Decisión:** Reconciliar spec `ci-test-sharding` (requiere fixed-name bridge job) con impl (merge folded into client-coverage). Decidir: rename requirement o add job.

### D3: Per-shard artifact naming (F4)

**Decisión:** Suffix all artifacts with shard index. Implement JUnit merge (one check per workspace). Bundle with enabling change.

### D4: Duration-based balancing (F2)

**Decisión:** Evaluar `vitest-shard-balancer` o esperar Vitest#9184. No implementar custom sequencer. Si se adopta, renegotiate `sequence.sequencer` ownership boundary en el enabling change. Documentar como evaluación (no implementación) en este change.

### D5: Adaptive sizing (F3)

**Decisión:** Wire `shard-plan.mjs` en test-discovery. El script actualmente usa count-based (`min(maxShards, ceil(selected/perShardBudget))`). El 'duration-target mode' se refiere a pasar un budget basado en duración media por archivo (no en número de archivos). Extender `shard-plan.mjs` para aceptar `--perShardBudget` como duración en segundos (no número de archivos).

### D6: Selection centralization (F5)

**Decisión:** Resolver scope+selection en test-discovery, emitir selected-file list. Derivar shard count from selection size. RENEGOTIAR guard D7 del spec `ci-test-impact-analysis` ("scope resolution runs identically in every shard leg") — centralizar es más eficiente. El fallback empty-selection (RAN==0 → full suite) se preserva centralmente.

### D7: Completeness check (F6)

**Decisión:** Post-merge assert union completeness. Incondicional — el spec `ci-test-sharding` requiere union completeness como invariante. No depende de F2.

### D8: Balance observability (F7)

**Decisión:** Per-shard durations, max/min ratio, straggler share, billed-minutes en step summary + JSON artifact.

## Risks / Trade-offs

- Blob path fix puede romper CI si se elige path incorrecto. Mitigación: verificar en CI logs primero.
- Bridge job reconciliation puede requerir refactor de client-coverage. Mitigación: decidir rename vs add job antes de implementar.
- Adaptive sizing solo importa con N>1. Mitigación: implementar pero no activar hasta shards > 1.
- Duration balancing requiere renegotiar ownership boundary. Mitigación: documentar como decisión del enabling change.

## Migration Plan

1. Blob path fix (F1) — S
2. Bridge job reconciliation (F8) — S
3. Per-shard artifact naming (F4) — S
4. Balance observability (F7) — S
5. Adaptive sizing (F3) — S/M
6. Selection centralization (F5) — M
7. Completeness check (F6) — S
8. Duration balancing (F2) — M

No DB changes. No breaking changes. CI + config + script changes.
