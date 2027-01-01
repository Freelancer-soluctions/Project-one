# Proposal

## Why

Los gaps P3 (diferidos) de los tres temas investigados (Coverage Tripwire, Property-Based Testing, Narrow Integration) no se implementaron porque se priorizaron los P1 y P2. El usuario ha decidido que **no se diferirá más** — todos los gaps deben implementarse ahora. Este change implementa los 12 gaps P3 restantes en un solo change para evitar fragmentación y asegurar que la implementación sea completa.

## What Changes

### Coverage Tripwire (2 gaps)

- **E2E coverage**: Playwright `startJSCoverage` → `v8-to-istanbul` → lcov merge. Ejecutar E2E con cobertura del bundle real del client.
- **Codecov evaluation**: Evaluar Codecov (trends + PR comments + carryforward flags) vs. self-hosted. Si self-hosted es suficiente, documentar la decisión de no-adopción.

### Property-Based Testing (4 gaps)

- **fast-check 5.0 migration**: Migrar de 4.10.2 a 5.0.0 (ESM-only, `asyncProperty` dropped, plugins, Node ≥22.12). Usar `v5/preUpgrade` codemod.
- **interruptAfterTimeLimit**: Plugin para abortar async properties que exceden tiempo límite.
- **Vitest 5.2 native PBT**: Evaluar y adoptar recipes nativas (`random.draw`, per-run seed forking) cuando esté estable.
- **Component prop PBT**: Generar combinaciones válidas de props con fast-check + RTL para componentes UI (a11y invariants).

### Narrow Integration (6 gaps)

- **Image pre-pull/cache**: Pre-pull de imágenes Testcontainers en CI para reducir startup time.
- **TIA for narrow**: `test:narrow:changed` usando `tia-select.mjs` (activar cuando suite ≥8 archivos).
- **Local container reuse**: `withReuse()` gated a `!CI` para DX local.
- **Pool limits**: Pin `connection_limit` en URL de test para determinismo.
- **Multi-container/Redis**: Soporte para `@testcontainers/redis` en globalSetup.
- **Testcontainers Cloud**: Evaluar y documentar decisión (likely deferred due to governance).

## Capabilities

### New Capabilities

- `ci-e2e-coverage`: E2E coverage via Playwright + v8-to-istanbul.
- `ci-codecov-evaluation`: Codecov evaluation vs. self-hosted (documentar decisión).
- `pbt-fastcheck-v5-migration`: Migrar a fast-check 5.0.0.
- `pbt-interrupt-timeout`: interruptAfterTimeLimit plugin.
- `pbt-vitest-native-pbt`: Vitest 5.2 native PBT recipes.
- `pbt-component-props`: Component prop PBT con fast-check + RTL.
- `ci-narrow-image-cache`: Image pre-pull/cache en CI.
- `ci-narrow-tia`: TIA para narrow tests.
- `ci-narrow-container-reuse`: Local container reuse.
- `ci-narrow-pool-limits`: Pool limits en URL de test.
- `ci-narrow-multicontainer`: Multi-container/Redis support.
- `ci-narrow-testcontainers-cloud`: Testcontainers Cloud evaluation.

### Modified Capabilities

_(ninguna)_

## Impact

- E2E: `e2e/` Playwright config, coverage collection, lcov merge
- PBT: `apps/server/tests/setupTest.ts`, `apps/client/tests/setup/setupTest.js`, all `*.properties.unit.test.*` files
- Narrow: `apps/server/tests/narrow/globalSetup.ts`, `vitest.narrow.config.ts`, ci.yml
- Coverage: `.github/workflows/ci.yml`, `.coverage-baseline.json`

## Non-goals

- NO crear nuevos gaps ni diferir más (política del usuario: implementar todo).
- NO cambiar la arquitectura de tripwire/gate (floor ratchet + Sonar new-code).
- NO migrar a Istanbul provider (mantener v8).

## Riesgos

- fast-check 5.0 es ESM-only — puede romper imports en configs CJS. Mitigación: seguir el codemod `v5/preUpgrade`.
- E2E coverage requiere Chromium (limitación de v8-to-istanbul). Mitigación: documentar limitación.
- Testcontainers Cloud introduce dependencia externa (tokens en CI). Mitigación: evaluar y documentar decisión de no-adopción si governance lo bloquea.
- Component prop PBT puede ser lento con muchas combinaciones. Mitigación: limitar numRuns.

## Dependencias

- `ci-coverage-include-universe` (P1) — debe implementarse primero.
- `ci-coverage-enforcement-improvements` (P2) — preferiblemente implementado primero (merge-order). Si no está completo, este change puede implementarse independientemente para los gaps que no dependen de trend history/sticky comments.
- `ci-pbt-gaps-implementation` (P1) — debe implementarse primero.
- `ci-narrow-integration-gaps` (P1) — debe implementarse primero.
- `pbt-candidate-locations` (P2) — preferiblemente implementado primero (merge-order). Si no está completo, la migración fast-check 5.0 se aplica solo a los property files existentes.
