# Proposal

## Why

Nuestro pipeline de snapshot testing (Vitest v4.1.12, 83 componentes snapshotted: 37 inline F1 + 20 externo F2 + 26 inline F3) tiene una implementación formalizada y auditable (spec `client-snapshot-testing` con 16 requirements, gates de higiene BLOCKING, nightly drift detection). Sin embargo, un research comparativo contra el state of the art (Playwright VRT, Vitest 5, qain/emdash/agentsnap PR diff comments, arXiv 2610.29549) identificó 4 gaps de alto valor que no hemos implementado:

1. **PR snapshot-diff visibility**: No hay visualización de diffs de snapshots en PRs — los reviewers no pueden ver qué cambió sin abrir el diff completo
2. **Snapshot coverage metric**: No hay métrica de qué % de componentes están snapshotted — sin target medible
3. **ARIA snapshots**: No hay protección de regresión de accesibilidad via accessibility tree snapshots (Playwright v1.60 `toMatchAriaSnapshot`)
4. **Vitest 5 upgrade**: Prerequisito para VRT built-in (`toMatchScreenshot`), custom matchers API, `fsModuleCache` estable

Estos gaps afectan review visibility (1), accountability (2), a11y regression (3) y capacidad futura (4).

## What Changes

- **PR snapshot-diff comment**: Job en ci.yml que genera un sticky PR comment con el diff de snapshots (.snap + inline) vs merge-base, listando entries added/modified/removed por componente
- **Snapshot coverage metric + ratchet gate**: Script que enumera componentes → grep `toMatchSnapshot`/`toMatchInlineSnapshot` → emite % snapshotted + ratchet gate (reutiliza template de `client-snapshot-size`)
- **ARIA snapshots**: Playwright `toMatchAriaSnapshot()` en e2e para componentes críticos (a11y regression sin pixel flakiness)
- **Vitest 5 upgrade**: Actualizar a v5.1.2+, auditar migration (unawaited async assertions, pretty-format snapshot churn, `.vitest/` artifact paths)
- **Custom serializers**: `expect.addSnapshotSerializer()` para strip volatile fields (ids, timestamps) en serialization time
- **Subtree custom matchers**: `Snapshots` composable para matchers de dominio (snapshot only `<table>` subtree)
- **VRT pilot**: Playwright `toHaveScreenshot` para componentes críticos, reutilizando la infraestructura VRT existente (`visual-regression` blocking ya calibrado, baselines Linux en Docker); sin config ni job paralelo

## Capabilities

### New Capabilities

- `ci-snapshot-pr-diff`: Sticky PR comment con diff de snapshots vs merge-base (P1)
- `ci-snapshot-coverage-metric`: Métrica de % componentes snapshotted + ratchet gate (P1)
- `ci-snapshot-aria`: ARIA snapshots para a11y regression (P1)
- `ci-snapshot-vitest5-migration`: Upgrade Vitest 5 + migration audit (P1, prerequisito)
- `ci-snapshot-custom-serializers`: Custom serializers para reducir fixture-freezing (P2)
- `ci-snapshot-subtree-matchers`: Subtree custom matchers para oversized snapshots (P2)
- `ci-snapshot-vrt-pilot`: Visual Regression Testing pilot con Playwright (P2)

### Modified Capabilities

- `client-snapshot-testing`: Reconcile maxOutputLength value (spec says 10000, spec prose says 100000, actual config is 25000) and update task 8 accordingly

## Impact

- **Affected files**: `.github/workflows/ci.yml` (nuevo job PR diff comment, coverage metric gate), `scripts/ci/snapshot-*` (nuevos scripts), `apps/client/vitest.config.js` (custom serializers), `e2e/` (ARIA snapshots, VRT pilot), `package.json` (vitest v5)
- **Dependencies**: `vitest@^5.1.2`, `@vitest/browser-playwright` (para VRT), Playwright (ya instalado en e2e)
- **Systems**: CI pipeline snapshot hygiene, prebuild-tests-complete aggregator
- **Risk**: Medio — Vitest 5 migration puede churnear snapshots (pretty-format replaces loupe)

## Non-goals

- No se implementa snapshot update bot (conflicto deliberado con snapshot-update-gate; requiere amendment del spec)
- No se implementa global parallelism (remove maxWorkers:1) — riesgo de determinism; medir primero
- No se implementa monorepo shared snapshots (resolveSnapshotPath) — acoplamiento prematuro (solo 1 client app)
- No se implementa RSC snapshot testing — no aplicable a Vite SPA
- No se implementa locale/viewport snapshot matrix — valor limitado sin VRT (hacer después de P2 VRT pilot)

## Riesgos

- Vitest 5 migration puede churnear snapshots (pretty-format replaces loupe, unawaited async assertions ahora fallan) → mitigación: migration audit con snapshot-churn review
- PR diff comment puede ser ruidoso si hay muchos snapshots → mitigación: agrupar por componente, solo mostrar entries added/modified/removed
- ARIA snapshots pueden tener falsos positivos por cambios de DOM que no afectan accesibilidad → mitigación: advisory primero, blocking tras calibración
- VRT pilot puede ser flaky por anti-aliasing → mitigación: threshold tolerante, baseline-in-Docker, advisory primero

## Dependencias

- Research documentado en docs/ci-cd/pre-merge-gates-governance.md (verificación de Snapshot Tests)
- Vitest 5 release notes: https://github.com/vitest-dev/vitest/releases/tag/v5.0.0
- Playwright ARIA snapshots: https://playwright.dev/docs/api/class-pageassertions#page-assertions-to-match-aria-snapshot
- arXiv 2610.29549: On the Effectiveness of Snapshot Testing
