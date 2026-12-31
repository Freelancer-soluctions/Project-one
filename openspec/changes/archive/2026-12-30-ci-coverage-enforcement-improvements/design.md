# Design

## Context

El tripwire de coverage tiene 6 gaps P2 que mejoran enforcement, visibilidad y granularidad. Todos son mejoras al pipeline existente (scripts, CI jobs, baseline), no cambios arquitectónicos. El universo de coverage se estabilizará con `ci-coverage-include-universe` (P1) antes de implementar estos.

## Goals / Non-Goals

**Goals:**

- Cross-analysis de mutation survivors vs coverage
- Sticky PR comment con diff-coverage verdict
- Integration coverage thresholds (blocking)
- Per-module floors (15 módulos)
- Trend history (append mensual + badge)
- Branch como métrica primaria en ratchet

**Non-Goals:**

- Gaps P3 (E2E coverage, Codecov evaluation)
- No cambiar el proveedor de coverage (v8 → istanbul)
- No migrar a per-worker DBs

## Decisions

### D1: Mutation × coverage cross-analysis

**Decisión:** Crear `scripts/ci/mutation-coverage-cross.mjs` que lee `reports/mutation/mutation-report.json` y `coverage-summary.json`, produce buckets por archivo. Gate para critical paths (no new `covered-but-surviving`).

**Razón:** Stryker `coverageAnalysis: 'off'` no distingue NoCoverage de Survived. El cross-analysis da esa señal sin cambiar el modo de Stryker (que es honesto para el score).

### D2: Sticky PR comment

**Decisión:** Reutilizar el patrón de sticky comment de snapshots (`ci.yml:1731-1749`). Step con `if: always()` después de diff-coverage.

**Razón:** El patrón ya existe y funciona. Solo hay que adaptarlo para coverage.

### D3: Integration thresholds

**Decisión:** Definir thresholds conservadores (medido - 5%) en `.coverage-policy.json` (sección `thresholds.server.integration` — schema es `thresholds.<workspace>.<type>`). Drop `|| true` en ci.yml:3988. Mantener D18 deferral para diff-scoped.

**Razón:** El guard ya soporta `--type integration`. Solo falta definir thresholds y hacerlo blocking.

### D4: Per-module floors

**Decisión:** Generar globs por módulo en `.coverage-baseline.json` Y en los vitest configs (lockstep, patrón ratchet-cron.mjs:90-132). Seed floors con valores medidos. `check-coverage.mjs` enforce desde los configs; `.coverage-baseline.json` es el espejo auditado.

**Razón:** El guard ya soporta globs. Solo falta poblar el baseline.

### D5: Trend history

**Decisión:** Extender `coverage-ratchet-monthly.yml` para append a `reports/coverage-history.json` y commit via bot PR (patrón existente). Badge Shields.io dynamic JSON.

**Razón:** Reutiliza infraestructura existente (ratchet-monthly). Costo mínimo.

### D6: Branch as primary metric

**Decisión:** Ordenar moves en ratchet proposal con branches primero, flagged como primary. Actualizar `.coverage-policy.json` objectives (ya 70 client, 75 server).

**Razón:** Branch es la métrica más significativa (Inozemtseva & Hopkins, ISSTA 2014). Cambio cosmético en el output del ratchet.

## Risks / Trade-offs

- [Mutation report format] → Verificar formato de Stryker report antes de implementar cross-analysis.
- [Per-module floors maintenance] → 15 módulos × 4 métricas = 60 entries. Mitigación: generar via script, no manual.
- [Integration coverage baja] → Empezar con floors conservadores (medido - 5%). Ratchet upward después.
- [Mutation report location] → El join de mutation×coverage requiere que ambos inputs existan en el mismo job. Decidir si se agrega un step de coverage al mutation nightly o se descarga el artifact de coverage en un job programado.
- [Trend history persistence] → Usar bot PR pattern existente. No requiere infraestructura nueva.

## Migration Plan

1. Cross-analysis script + gate (M)
2. Sticky PR comment (S)
3. Integration thresholds (M)
4. Per-module floors (M)
5. Trend history (S-M)
6. Branch as primary (S)

No DB changes. No breaking changes. Scripts + CI + baseline changes.
