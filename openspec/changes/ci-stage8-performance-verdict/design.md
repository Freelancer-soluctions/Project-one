# Design - ci-stage8-performance-verdict

## Decisiones

### D1. Veredicto fuera de k6

`handleSummary` recibe resultados pero no decide el exit code. El veredicto se calcula en `perf-verdict.mjs`
(precedente: `scripts/ci/render-task-definition.mjs`). Corrida abortada o sin summary → FAIL.

### D2. Spike ±10% post-run

Los thresholds de k6 son expresiones estáticas (BNF: agregación operador float). No pueden comparar fases ni
contra baseline.json. Escenarios etiquetados por fase (base/burst/recovery vía `startTime`) y comparación calculada después.

### D3. CPU del generador

k6 no expone métrica de CPU nativa. Muestreo con `pidstat` (o proxy `dropped_iterations`), registrado en el run record.

### D4. Warn-only ≤3 corridas

No es feature de k6; se implementa en el script de veredicto con modo configurable → veredicto `WARN-ONLY`.

### D5. k6-action archivado

Migrar `grafana/k6-action@v0.3.1` a `grafana/setup-k6-action` + `grafana/run-k6-action`.

## Archivos afectados

- Nuevo `scripts/ci/perf-verdict.mjs` + test.
- `.github/workflows/ci.yml` (Stage 8 jobs).
- `baseline.json` (versionado, CODEOWNERS).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §72, §23.3.
