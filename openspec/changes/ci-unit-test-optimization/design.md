# Design

## Context

El pipeline CI ejecuta unit tests con Vitest v4.1.12, pero la configuración actual serializa la ejecución
(`maxWorkers: 1` en CI) y no aprovecha las mejoras de paralelización de Vitest 5. Un research comparativo
(BuildPulse, Trunk, Datadog Test Optimization, CloudBees Smart Tests, Vitest 5) identificó 4 gaps de alto valor
más 2 de medio valor.

Ver `docs/ci-cd/pre-merge-gates-governance.md` (verificación de Unit Tests) para el análisis completo.

## Goals / Non-Goals

**Goals:**

- Desbloquear paralelización CI (maxWorkers: 1 → threads + workers)
- Actualizar a Vitest v5.1.2+ (prerequisito para paralelización)
- Implementar transform-cache CI caching (fix no-op exclude)
- Implementar flaky auto-detection cross-run (extender flaky-metric.mjs)
- Activar async leak detection (detectAsyncLeaks + logHeapUsage)
- Implementar benchmark regression gate (nightly, non-blocking → blocking)

**Non-Goals:**

- No se implementa AI test generation (emerging, bajo ROI)
- No se implementa predictive test selection (Launchable/CloudBees) — TIA diff-grep cubre ~80%
- No se implementa remote test result caching (no hay solución nativa Vitest)
- No se implementa test result deduplication (no hay solución mainstream)
- No se implementa test data factories (fixtures ya son deterministas)

## Decisions

### D1: Vitest 4→5 upgrade como prerequisito

**Decisión:** Actualizar a Vitest v5.1.2+ antes de implementar paralelización.

**Razón:** Vitest 5 (v5.0.0 Sep 3 2026 → v5.1.2) tiene 65 breaking changes y requiere Node ≥22.12 + Vite ≥6.4.
La paralelización mejorada (pool: threads con workers múltiples, fsModuleCache estable, --last-failed,
bench rewrite, vitest doctor) solo está disponible en v5.

**Alternativa considerada:** Mantener v4 y solo cambiar maxWorkers. Rechazada porque v4 no tiene las mejoras
de paralelización que justifican el cambio.

### D2: Pool threads vs forks

**Decisión:** Usar `pool: 'threads'` (más rápido que `forks` en proyectos grandes) con `isolate: true` por defecto.

**Razón:** La documentación oficial de Vitest recomienda threads para proyectos grandes. `isolate: true` se mantiene
para evitar race conditions por estado compartido (incidente de vi.mock cache poisoning del 2026-10-03).

**Alternativa considerada:** `pool: 'forks'` con `isolate: false`. Rechazada porque el incidente de cache poisoning
demostró que isolate: false causa bugs silenciosos.

### D3: Transform-cache caching (no results cache)

**Decisión:** Cachear `node_modules/.vite` keyed on `hashFiles('package-lock.json')` con `restore-keys`.
NO cachear results cache (`node_modules/.cache/vitest`).

**Razón:** El transform cache (Vite dep optimizer) es determinista (keyed on lockfile). El results cache reordena
tests → señal no-determinista en CI. Además, `exclude: node_modules/.cache/vitest` en actions/cache es no-op
(actions/cache no soporta `exclude`).

**Implementación:**

```yaml
- uses: actions/cache@v4
  with:
    path: |
      node_modules/.vite
      apps/client/node_modules/.vite
      apps/server/node_modules/.vite
    key: ${{ runner.os }}-vite-${{ hashFiles('**/package-lock.json') }}
    restore-keys: |
      ${{ runner.os }}-vite-
```

### D4: Flaky auto-detection cross-run

**Decisión:** Extender `flaky-metric.mjs` para detección cross-run (mismo SHA, outcomes flippantes) con
auto-quarantine por failure-rate policy (≥3 fallos en 5 runs).

**Razón:** La industry baseline (BuildPulse, Trunk, Datadog) es detección cross-run con auto-quarantine.
Nuestro quarantine YAML es manual. Ya emitimos JUnit XML que es el formato de entrada.

**Implementación:** Script que compara outcomes del mismo test en múltiples runs del mismo commit SHA,
auto-agrega a quarantine.yml si failure-rate ≥ threshold, auto-remueve si pasa en N runs consecutivos.

### D5: Async leak detection

**Decisión:** Activar `detectAsyncLeaks: true` y `logHeapUsage: true` en configs de CI.
Agregar heap-based retention assertions con `@memlab/core` para tests de retención.

**Razón:** Config-only, bajo riesgo. Detecta bug class que el reporter `why-is-node-running` solo insinúa.
@memlab/core proporciona `tagObject` + `hasObjectWithTag` para assertions de retención.

### D6: Benchmark regression gate

**Decisión:** Crear `.bench.*` files con baselines commiteadas. Gate nightly non-blocking → blocking tras calibración.

**Razón:** Vitest 5 reescribió benchmarking (`bench` como test-context fixture, `writeResult`/`bench.from()`
baselines, `bench.compare`). Non-blocking primero para calibrar, luego blocking.

### D7: Pre-push scoped tests fix

**Decisión:** Modificar pre-push-tests.mjs para verificar disponibilidad de DB antes de ejecutar tests, y eliminar el fallback a suite completa cuando --changed falla por error de DB o 0 tests.

**Razón:** El fallback a suite completa se activa cuando --changed falla (por falta de DB) o ejecuta 0 tests. Esto hace que el hook parezca ejecutar toda la suite, lo que no es el comportamiento deseado. El hook debe solo ejecutar tests de archivos cambiados.

**Implementación:**

- Verificar si PostgreSQL está disponible (localhost:5432) antes de ejecutar tests
- Si no hay DB: skip con aviso, salir 0 (no bloquear push)
- Si --changed falla por error de DB: propagar error (exit 1), NO hacer fallback
- Si --changed ejecuta 0 tests: skip con aviso, NO hacer fallback
- Fallback a suite completa solo cuando --changed ejecuta tests exitosamente pero el reporte JSON no se genera

**Alternativa considerada:** Mantener el fallback actual. Rechazada porque el usuario reporta que el hook parece ejecutar toda la suite, lo que no es el comportamiento deseado.

## Risks / Trade-offs

- [Vitest 5 upgrade puede romper tests existentes] → Mitigación: upgrade incremental, validar suite completa
- [Paralelización puede exponer race conditions] → Mitigación: `isolate: true` por defecto, auditar tests con estado compartido
- [Flaky auto-detection cross-run puede generar falsos positivos] → Mitigación: threshold ≥3 fallos en 5 runs antes de auto-quarantine
- [Benchmark regression gate puede ser ruidoso] → Mitigación: nightly non-blocking primero, blocking tras calibración

## Migration Plan

1. **Fase 1 (Upgrade):** Actualizar Vitest a v5.1.2+, validar suite completa, fix breaking changes
2. **Fase 2 (Parallelization):** Cambiar maxWorkers → threads, gated por vitest doctor + métricas
3. **Fase 3 (Cache + Async leaks):** Implementar transform-cache caching y async leak detection
4. **Fase 4 (Flaky detection):** Extender flaky-metric.mjs cross-run + auto-quarantine
5. **Fase 5 (Benchmarks + Browser Mode):** Crear .bench files + configurar Browser Mode advisory

Cada fase es independiente y puede desplegarse por separado.

## Open Questions

(none — all decisions resolved)
