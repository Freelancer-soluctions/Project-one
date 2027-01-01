# Design

## Context

El pipeline de snapshot testing (Vitest v4.1.12, 83 componentes snapshotted) tiene una implementación formalizada (spec `client-snapshot-testing` con 16 requirements). Un research comparativo (Playwright VRT, Vitest 5, qain/emdash/agentsnap, arXiv 2610.29549) identificó 4 gaps de alto valor + 3 de medio valor.

Ver `docs/ci-cd/pre-merge-gates-governance.md` (verificación de Snapshot Tests) para el análisis completo.

## Goals / Non-Goals

**Goals:**

- Implementar sticky PR comment con diff de snapshots vs merge-base (P1)
- Implementar snapshot coverage metric + ratchet gate (P1)
- Implementar ARIA snapshots para a11y regression (P1)
- Actualizar a Vitest 5 + migration audit (P1, prerequisito)
- Implementar custom serializers para reducir fixture-freezing (P2)
- Implementar subtree custom matchers para oversized snapshots (P2)
- Implementar VRT pilot con Playwright (P2)

**Non-Goals:**

- No se implementa snapshot update bot (conflicto con snapshot-update-gate; requiere amendment)
- No se implementa global parallelism (remove maxWorkers:1) — riesgo de determinism
- No se implementa monorepo shared snapshots (resolveSnapshotPath) — acoplamiento prematuro
- No se implementa RSC snapshot testing — no aplicable a Vite SPA
- No se implementa locale/viewport snapshot matrix — valor limitado sin VRT

## Decisions

### D1: PR snapshot-diff comment — custom script, no off-the-shelf

**Decisión:** Construir un script propio (`scripts/ci/snapshot-pr-diff.mjs`) que diffee `.snap` files e inline snapshot blocks contra merge-base, y publique un sticky PR comment.

**Razón:** No existe herramienta off-the-shelf para Vitest inline snapshots. Las herramientas existentes (qain, emdash, agentsnap) solo cubren `.snap` externos.

**Implementación:**

- Agregar `pull-requests: write` a los permisos del job (actualmente `contents: read`)
- Script que lee el diff de PR, extrae archivos `.snap` y `.ui.test.jsx` modificados
- Para cada archivo, compara entries added/modified/removed vs merge-base
- Publica/actualiza un sticky comment (usando `actions/github-script` o `gh pr comment`)

### D2: Snapshot coverage metric — custom script reusing client-snapshot-size template

**Decisión:** Enumerar componentes de `apps/client/src` → grep `toMatchSnapshot`/`toMatchInlineSnapshot`/`toMatchFileSnapshot` → emitir % snapshotted + ratchet gate.

**Razón:** No existe herramienta estándar. El template de `client-snapshot-size` (size + orphan check) se reutiliza.

**Implementación:**

- Denominador: archivos `*.ui.test.jsx` en `apps/client/src` (excluyendo `__tests__`, `__mocks__`, `__fixtures__`)
- Script `scripts/ci/snapshot-coverage.mjs` que enumera componentes y detecta snapshot assertions
- Gate que falla si % < ratchet floor
- Ratchet floor versionado en el script (no puede decrecer sin aprobación)

### D3: ARIA snapshots — Playwright toMatchAriaSnapshot en e2e

**Decisión:** Usar Playwright `toMatchAriaSnapshot()` en e2e para componentes críticos. Vitest browser mode se rechaza (requiere v5 upgrade + @vitest/browser-playwright, y el overhead de boots es alto para CI).

**Razón:** Playwright ya está instalado en e2e. `toMatchAriaSnapshot()` (v1.60+) es determinístico (YAML del accessibility tree, no pixels). Vitest browser mode requiere upgrade a v5 + @vitest/browser-playwright.

**Implementación:**

- Tests ARIA en e2e con `toMatchAriaSnapshot()` para componentes críticos
- Advisory (non-blocking) inicialmente, blocking tras calibración

### D4: Vitest 5 upgrade como prerequisito

**Decisión:** Actualizar a Vitest v5.1.2+ antes de implementar VRT y custom matchers.

**Razón:** Vitest 5 tiene breaking changes que afectan snapshots:

- Unawaited `toMatchFileSnapshot`/`resolves` ahora fallan (antes pasaban)
- `pretty-format` reemplaza `loupe` → algunos snapshots pueden cambiar
- `.vitest/` entrypoint eliminado → verificar imports
- Artifacts movidos a `.vitest/` (failure screenshots, HTML/JSON/JUnit reporters)

**Implementación:**

- Actualizar vitest a v5.1.2+
- Auditar snapshot churn (cambios por pretty-format)
- Verificar artifact paths en CI

### D5: Custom serializers para volatile fields

**Decisión:** Usar `expect.addSnapshotSerializer()` para strip campos volátiles (ids, timestamps, random keys) en serialization time.

**Razón:** Reduce la dependencia de fixture freezing. Ataca la causa raíz de las constraints de determinism.

**Implementación:**

- Serializers en `apps/client/src/test/serializers/` para campos comunes (uuid, date, id)
- Configurar en vitest.config.js via `snapshotSerializers`

### D6: Subtree custom matchers para oversized snapshots

**Decisión:** Usar `expect.extend` con custom matchers de Vitest que capturen solo subárboles del DOM (e.g., `<table>` subtree). La API `Snapshots` composable no existe en Vitest; se implementa via `expect.extend({ toMatchTableSnapshot(received, ...) })`.

**Razón:** Alimenta la deuda de remediation (19 inline >50 líneas, 74 `.snap` entries >50 líneas). Snapshots más pequeños son más revisables.

**Implementación:**

- Matcher `toMatchTableSnapshot()` que captura solo el subtree de `<table>`
- Aplicar a datatables (F2 set) para reducir tamaño de snapshots

### D7: VRT pilot con Playwright (reutiliza la infraestructura existente)

**Decisión:** El VRT pilot reutiliza la infraestructura VRT existente: `playwright.visual.config.js`, `e2e/tests/visual/visual.spec.js` (signIn/signUp con `toHaveScreenshot`), baselines Linux en Docker y el job `visual-regression` ya blocking y calibrado. No se crea config ni job advisory paralelo.

**Razón:** Ya existe VRT blocking calibrado con umbrales documentados (`threshold: 0.2`, `maxDiffPixelRatio: 0.02`) y entorno Docker fijo. Crear un pilot paralelo duplicaría infraestructura sin aportar cobertura nueva.

**Implementación:**

- Reutilizar tests, baselines y job existentes (task 7.6)
- Verificación en PR de prueba pendiente (task 7.4)

## Risks / Trade-offs

- [Vitest 5 migration puede churnear snapshots] → Mitigación: migration audit con snapshot-churn review
- [PR diff comment puede ser ruidoso] → Mitigación: agrupar por componente, solo entries added/modified/removed
- [ARIA snapshots pueden tener falsos positivos] → Mitigación: advisory primero, blocking tras calibración
- [VRT pilot puede ser flaky por anti-aliasing] → Mitigación: threshold tolerante, baseline-in-Docker, advisory primero

## Migration Plan

1. **Fase 1 (Vitest 5 upgrade):** Actualizar a v5.1.2+, auditar snapshot churn, verificar artifact paths
2. **Fase 2 (PR diff comment + coverage metric):** Implementar scripts y gates en ci.yml
3. **Fase 3 (ARIA snapshots):** Agregar tests en e2e, advisory
4. **Fase 4 (Custom serializers + subtree matchers):** Implementar en apps/client
5. **Fase 5 (VRT pilot):** Playwright toHaveScreenshot advisory → blocking

Cada fase es independiente y puede desplegarse por separado.

## Open Questions

(none — all decisions resolved)
