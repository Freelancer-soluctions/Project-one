## Why

Los 7 changes de Stage 4 (TESTING) repiten las mismas enmiendas sistémicas (wiring al agregador `postbuild-tests-complete`,
consumo de `transfer-package`, convención de evidencia `evidence-<job>-<run_id>`, flaky protected paths) en cada proposal
y tasks. Esto genera duplicación y riesgo de drift entre cambios. Un mini-change transversal centraliza estas convenciones
para que los 7 changes las referencien en lugar de reimplementarlas.

## What Changes

- **Convención de wiring al agregador**: todos los jobs nuevos de Stage 4 SHALL entrar en `needs` de
  `postbuild-tests-complete` y autorizar su path-scope en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`),
  con tests `npm run test:scripts`.
- **Convención de consumo del artefacto**: los jobs que consumen la imagen del Stage 3 SHALL usar `transfer-package`
  (tar → `docker load`), mismo patrón que `image-boot-smoke` (artifact del job reusable `build` en el mismo run; si se
  reintroduce una descarga cross-workflow, el presupuesto se testea en `workflow-polling-budget.test.mjs`). No "digest
  publicado" (eso es Stage 5). Los jobs frontend (visual, a11y)
  consumen `client-dist` (ci.yml:3492/4030). Los jobs source-level (security-functional) declaran explícitamente que NO
  consumen transfer-package.
- **Convención de evidencia**: todos los jobs adoptan `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH +
  export externo 7 años, contenido mínimo por tipo de job, `if: always()`), definida en `ci-test-evidence`.
- **Convención de flaky protected paths**: los security gates y contract tests NO se cuarentenan (§23.3, protected paths:
  auth, pagos, migraciones DB, contract tests, security gates).
- **Convención de modo de activación**: todo gate SHALL declarar explícitamente su modo: **blocking desde día 1**
  (default) o **ratchet con baseline y expiración** (solo si hay violaciones preexistentes desconocidas o FP no medido).
  Ningún gate SHALL usar `continue-on-error: true` ni advisory ciego (≥1 run sin criterio de graduación). Los gates que
  genuinamente necesitan ramp-up (a11y, visual regression) usan ratchet con baseline commiteado y criterio de
  graduación documentado.
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-stage4-wiring-conventions`: Convenciones transversales de Stage 4 — wiring al agregador, consumo de artefacto,
  evidencia y flaky protected paths, centralizadas para que los 7 changes las referencien.

### Modified Capabilities

- Ninguna: los 7 changes referencian esta convención en lugar de reimplementarla.

## Impact

- **Docs**: convención centralizada en `docs/ci-cd/` o `docs/quality/`.
- **7 changes de Stage 4**: referencian esta convención en lugar de duplicarla.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No implementa los jobs (eso es cada change individual).
- No toca las cajas SECURITY/QUALITY del Stage 4.
- No modifica el agregador ni los scripts (solo documenta la convención de uso).
- Los jobs nocturnos (ej. fuzz de parsers/Jazzer, si se añaden) NO entran en `needs` de `postbuild-tests-complete`.

## Riesgos

- **Drift**: si un change no referencia la convención, se desincroniza. Mitigación: check de revisión en PR.
- **Duplicación residual**: los 7 changes ya tienen las enmiendas en sus tasks; este change las centraliza pero no las
  elimina de los changes existentes.

## Dependencias

- Depende de `ci-test-evidence` (convención de evidencia).
- Depende de los 7 changes de Stage 4 (los referencia).
- No depende de otros changes abiertos.
