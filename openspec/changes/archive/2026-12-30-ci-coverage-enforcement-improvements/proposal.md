# Proposal

## Why

El tripwire de coverage tiene 6 gaps P2 que mejoran el enforcement, la visibilidad y la granularidad del pipeline de coverage. Actualmente: (1) Stryker corre con `coverageAnalysis: 'off'` — survivors en código cubierto son indistinguibles de código no cubierto; (2) el diff de coverage es blocking pero solo visible en logs; (3) la coverage de integración se recolecta pero es advisory (`|| true`) sin thresholds; (4) los floors son solo globales + 3-4 globs — un módulo al 10% se oculta detrás de uno al 95%; (5) no hay serie temporal de coverage para demostrar que el ratchet sube; (6) el ratchet empuja las 4 métricas por igual aunque branches es la más significativa. Estos gaps son mejoras al pipeline existente, no cambios arquitectónicos.

## What Changes

- **Mutation × coverage cross-analysis**: Script que cruza survivors de Stryker con coverage-summary.json → bucket "covered-but-surviving" (tests ejecutan el código pero no asertan el comportamiento). Gate para critical paths.
- **Sticky PR comment con diff-coverage**: Reutilizar el patrón de sticky comment de snapshots para publicar el verdict de diff-coverage.mjs en el PR.
- **Integration coverage thresholds**: Definir thresholds para integration coverage (spec `coverage-per-type-thresholds` ya existe), drop `|| true` en ci.yml.
- **Per-module floors**: Globs por módulo en `.coverage-baseline.json` (15 módulos), enforced por `check-coverage.mjs`.
- **Coverage trend history**: Append de totales a `coverage-history.json` en el ratchet-monthly workflow + badge.
- **Branch como métrica primaria**: Ratchet proposal ordena moves con branches primero.

## Capabilities

### New Capabilities

- `ci-coverage-mutation-cross`: cross-analysis de survivors vs coverage por archivo.
- `ci-coverage-pr-comment`: sticky PR comment con diff-coverage verdict.
- `ci-coverage-integration-thresholds`: thresholds blocking para integration coverage.
- `ci-coverage-per-module-floors`: floors por módulo (15 módulos).
- `ci-coverage-trend-history`: serie temporal de coverage + badge.
- `ci-coverage-branch-primary`: branches como métrica primaria en ratchet.

### Modified Capabilities

_(ninguna)_

## Impact

- `scripts/ci/mutation-coverage-cross.mjs` — nuevo script
- Extender `coverage-ratchet-monthly.yml` para append a `reports/coverage-history.json` (patrón bot PR existente)
- `.github/workflows/ci.yml` — sticky comment step, drop `|| true` integration, per-module floors
- `.coverage-baseline.json` — globs por módulo
- `scripts/ci/coverage-ratchet-cron.mjs` — ordenar moves con branches primero
- `docs/learning/coverage-tripwire-floor-ratchet.md` — actualizar

## Non-goals

- NO implementar gaps P3: E2E coverage (Playwright startJSCoverage), Codecov evaluation.
- NO cambiar el proveedor de coverage (v8 → istanbul).
- NO modificar la arquitectura de tripwire/gate (floor ratchet + Sonar new-code).
- NO migrar a per-worker DBs ni multi-container.

## Riesgos

- Mutation × coverage cross-analysis requiere correlacionar Stryker report con coverage-summary.json; formato de Stryker report puede variar.
- Per-module floors con 15 módulos × 4 métricas = 60 entries en baseline; mantener manualmente es tedioso. Mitigación: generar via script.
- Integration thresholds requieren medir coverage de integración primero (puede ser baja). Mitigación: empezar con floors conservadores (medido - 5%).
- Trend history requiere persistir datos entre runs (git commit o artifact). Mitigación: usar el patrón existente de ratchet-monthly (bot PR).

## Dependencias

- `ci-coverage-include-universe` (P1) — debe implementarse primero para estabilizar el universo de coverage.
- `coverage-tripwire-ratchet` (archivado) — infraestructura base de ratchet.
- `coverage-tripwire-phase3-gates` (archivado) — gates de CI.
