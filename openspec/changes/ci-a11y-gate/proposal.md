## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) y §36.3.3 listan Accessibility Scan (WCAG 2.1 AA, axe-core) como gate
de UI contra el frontend construido. Playwright `accessibility-testing` usa `@axe-core/playwright` con tags
`wcag2a/aa` + `wcag21a/aa`. Hoy no existe ningún job de a11y en CI. axe-core solo cubre ~57% de issues WCAG
automáticamente (Deque), y solo tiene 1 regla WCAG 2.2 (`target-size`, deshabilitada por defecto) → los criterios
nuevos de WCAG 2.2 quedan para revisión manual en Stage 7.

## What Changes

- **Job de Accesibilidad en Stage 4 (POST-BUILD)**: Playwright + `@axe-core/playwright`, tags `wcag2a/aa` + `wcag21a/aa`,
  WCAG 2.1 AA como gate.
- **Manual + WCAG 2.2 → Stage 7**: los criterios que axe no cubre (navegación por teclado, auth accesible, nuevos
  criterios 2.2) se validan en Stage 7.
- **Nota EN 301 549**: si se apunta a V4.1.1 (WCAG 2.2), los criterios 2.2 nuevos quedan 100% manuales.
- **Artifact de violaciones** en fallo para debugging/triage.
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-a11y-gate`: Gate de accesibilidad (WCAG 2.1 AA, axe-core) del frontend en Stage 4, con tags verificados y artifact
  de violaciones; manual + WCAG 2.2 → Stage 7.

### Modified Capabilities

- Ninguna.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.
- **Path-scoping frontend**: `repo-discovery.outputs.client`.
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Bootstrap compartido**: reutilizar proyecto Playwright + fixtures de auth de ci-security-functional.

## Impact

- **`ci.yml`**: nuevo job en Stage 4 (frontend, depende del build).
- **Consumo del artefacto**: SHALL consumir `client-dist` (ci.yml:3492/4030), paralelo al patrón transfer-package.
- **Artifact de violaciones** en fallo.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No añade visual regression (change separado `ci-visual-regression`).
- No toca las cajas SECURITY/QUALITY del Stage 4.
- No cubre WCAG 2.2 automáticamente (solo 1 regla, deshabilitada por defecto).

## Riesgos

- **Falsos positivos por reglas estrictas**: calibrar tags y exclusiones documentadas.
- **Acumulación de violaciones**: si no se corrigen, se acumulan; target 0 críticas, < 5 moderadas (§36.7).

## Dependencias

- Depende del build del frontend (Stage 3).
- Depende de Playwright browsers instalados en CI.
- Referencia `ci-stage4-wiring-conventions` (wiring/evidencia/protected paths/activation mode).
