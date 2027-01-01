# Proposal

## Why

Nuestro pipeline CI ejecuta unit tests con Vitest v4.1.12, pero la configuración actual serializa la ejecución
(`maxWorkers: 1` en CI) y no aprovecha las mejoras de paralelización de Vitest 5. Un research comparativo contra el
state of the art (BuildPulse, Trunk, Datadog Test Optimization, CloudBees Smart Tests, Vitest 5) identificó 4 gaps de
alto valor:

1. **CI runs serializados**: `maxWorkers: 1` en ambos configs → wall-clock time dominado por serialización
2. **Vitest 4→5**: v5 tiene 65 breaking changes pero entrega paralelización mejorada, `fsModuleCache` estable,
   `--last-failed`, bench rewrite y `vitest doctor`
3. **Transform-cache CI caching**: `exclude: node_modules/.cache/vitest` es no-op (actions/cache no tiene `exclude`);
   se cachea node_modules pero no el cache de Vite
4. **Flaky auto-detection cross-run**: la quarantine es YAML manual; la industry baseline es detección cross-run
   (mismo SHA, outcomes flippantes) con auto-quarantine

Estos gaps afectan performance (1, 2, 3) y mantenibilidad (4) del pipeline de unit tests.

## What Changes

- **Vitest 4→5 upgrade**: Actualizar a v5.1.2+, verificar compatibilidad con 65 breaking changes, Node ≥22.12, Vite ≥6.4
- **CI parallelization**: Cambiar `maxWorkers: 1` → `pool: 'threads'` con workers múltiples, gated por `vitest doctor` y métricas de duración
- **Transform-cache CI caching**: Cachear `node_modules/.vite` keyed on `hashFiles('**/package-lock.json')` con `restore-keys`; NO cachear results cache (reordena tests → señal no-determinista)
- **Commit-aware flaky auto-detection**: Extender `flaky-metric.mjs` para detección cross-run (mismo SHA, outcomes flippantes) con auto-quarantine por failure-rate policy
- **Async leak detection**: Activar `detectAsyncLeaks: true` y `logHeapUsage` en configs; agregar heap-based retention assertions
- **Pre-push scoped tests fix**: Corregir fallback a suite completa cuando --changed falla por DB o 0 tests; skip con aviso en lugar de fallback
- **Benchmark regression gate**: Crear `.bench.*` files con baselines commiteadas; gate nightly non-blocking → blocking

## Capabilities

### New Capabilities

- `ci-unit-test-parallelization`: Desbloquear paralelización CI (maxWorkers: 1 → threads + workers) (P0)
- `ci-unit-test-cache`: Transform-cache CI caching (fix no-op exclude) (P1)
- `ci-unit-test-flaky-detection`: Commit-aware flaky auto-detection (extender flaky-metric.mjs cross-run) (P1)
- `ci-unit-test-async-leaks`: Async leak detection (detectAsyncLeaks + heap-based retention) (P1)
- `ci-unit-test-benchmarks`: Benchmark regression gate (nightly, non-blocking → blocking) (P2)
- `ci-unit-test-browser-mode`: Vitest Browser Mode para componentes DOM-heavy (P2)
- `ci-prepush-scoped-tests`: Corregir hook pre-push para ejecutar solo tests de archivos cambiados (P1)

### Modified Capabilities

- ci-flaky-quarantine: Relax "no workflow SHALL create, modify or remove entries automatically" to permit bot-generated PRs with human merge (auto-quarantine and auto-removal remain prohibited)
- ci-caching: Narrow cache path to exclude Vitest results cache (node_modules/.cache/vitest) from CI caching

## Impact

- **Affected files**: `apps/client/vitest.config.js`, `apps/server/vitest.config.ts`, `apps/client/vitest.config.js`, `scripts/ci/flaky-metric.mjs`, `.github/flaky-quarantine.yml`, `.github/workflows/ci.yml` (test-unit-client, test-unit-server), `package.json` (vitest version, scripts)
- **Dependencies**: `vitest@^5.1.2`, `@vitest/browser-playwright` (para Browser Mode), `@memlab/core` (para heap assertions)
- **Systems**: CI pipeline unit test jobs, coverage ratchet, flaky quarantine
- **Risk**: Medio — Vitest 5 tiene 65 breaking changes; requiere validación exhaustiva

## Non-goals

- No se implementa AI test generation (emerging, bajo ROI)
- No se implementa predictive test selection (Launchable/CloudBees) — TIA diff-grep cubre ~80% del valor
- No se implementa remote test result caching (no hay solución nativa Vitest)
- No se implementa test result deduplication (no hay solución mainstream)
- No se implementa test data factories (fixtures ya son deterministas)

## Riesgos

- Vitest 5 upgrade puede romper tests existentes (65 breaking changes) → mitigación: upgrade incremental, validar suite completa
- Paralelización puede exponer race conditions en tests que asumen serialización → mitigación: `isolate: true` por defecto, auditar tests con estado compartido
- Flaky auto-detection cross-run puede generar falsos positivos → mitigación: threshold de failure-rate (≥3 fallos en 5 runs) antes de auto-quarantine
- Benchmark regression gate puede ser ruidoso → mitigación: nightly non-blocking primero, blocking tras calibración

## Dependencias

- Research documentado en docs/ci-cd/pre-merge-gates-governance.md (verificación de Unit Tests)
- Vitest 5 release notes: https://github.com/vitest-dev/vitest/releases/tag/v5.0.0
- BuildPulse Vitest cache guide: https://buildpulse.io/blog/vitest-cache-explained-ci
