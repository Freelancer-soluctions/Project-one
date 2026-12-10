## Purpose

Convenciones transversales de Stage 4 (POST-BUILD INTEGRATE) centralizadas: wiring al agregador, consumo de artefacto,
evidencia y flaky protected paths, para que los 7 changes las referencien en lugar de reimplementarlas.

## ADDED Requirements

### Requirement: Wiring al agregador

Todo job nuevo de Stage 4 SHALL entrar en `needs` del agregador correspondiente: jobs TESTING → `postbuild-tests-complete`
(modo `postbuild-tests`); jobs SECURITY → `postbuild-security-complete` (modo `postbuild-security`); jobs de análisis →
`postbuild-analysis-complete` (modo `postbuild-analysis`); y autorizar su path-scope en
`scripts/ci/stage-aggregator-verdict.mjs`, con tests `npm run test:scripts`.

#### Scenario: Wiring

- **WHEN** se añade un job nuevo al Stage 4
- **THEN** entra en `needs` del agregador correspondiente (postbuild-tests / postbuild-security / postbuild-analysis)
- **AND** su path-scope se autoriza en `stage-aggregator-verdict.mjs`
- **AND** los tests `npm run test:scripts` pasan

### Requirement: Consumo del artefacto (transfer-package)

Los jobs que consumen la imagen del Stage 3 SHALL usar `transfer-package` (tar → `docker load`), mismo patrón que
`image-boot-smoke` (artifact del job reusable `build` en el mismo run, sin polling cross-workflow; si se reintroduce
una descarga cross-workflow, el presupuesto se testea en `workflow-polling-budget.test.mjs`). No "digest publicado"
(eso es Stage 5).

#### Scenario: Consumo de imagen

- **WHEN** un job consume la imagen del Stage 3
- **THEN** usa `transfer-package` (tar → `docker load`)
- **AND** no usa "digest publicado" (Stage 5)

### Requirement: Consumo de client-dist (frontend)

Los jobs frontend (visual, a11y) SHALL consumir `client-dist` (ci.yml:3492/4030), paralelo al patrón transfer-package.

#### Scenario: Consumo frontend

- **WHEN** un job frontend consume el build
- **THEN** usa `client-dist` (ci.yml:3492/4030)

### Requirement: Declaración de no-consumo (source-level)

Los jobs source-level (security-functional) SHALL declarar explícitamente que NO consumen transfer-package ni client-dist.

#### Scenario: No-consumo

- **WHEN** un job es source-level
- **THEN** declara explícitamente que no consume transfer-package ni client-dist

### Requirement: Convención de evidencia

Todos los jobs SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo
7 años, contenido mínimo por tipo de job, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** un job sube evidencia
- **THEN** sigue la convención `evidence-<job>-<run_id>` de `ci-test-evidence`

### Requirement: Flaky protected paths

Los security gates y contract tests SHALL NO cuarentenarse (§23.3, protected paths: auth, pagos, migraciones DB, contract
tests, security gates).

#### Scenario: Protected paths

- **WHEN** un test de security gate o contract test es flaky
- **THEN** NO se cuarentena (protected path)

### Requirement: Modo de activación (blocking desde día 1 vs ratchet)

Todo gate de Stage 4 SHALL declarar explícitamente su modo de activación: **blocking desde día 1** (default) o
**ratchet con baseline y expiración** (solo si hay violaciones preexistentes desconocidas o FP no medido). Ningún gate
SHALL usar `continue-on-error: true` ni advisory ciego (≥1 run sin criterio de graduación).

#### Scenario: Modo blocking

- **WHEN** un gate no tiene violaciones preexistentes ni FP no medido
- **THEN** es blocking desde el día 1 (sin COE, sin advisory)

#### Scenario: Modo ratchet

- **WHEN** un gate tiene violaciones preexistentes o FP no medido
- **THEN** arranca con ratchet (baseline commiteado + expiración)
- **AND** tiene criterio de graduación documentado (ej. 0 violaciones críticas en ≥5 runs)

#### Scenario: Sin advisory ciego

- **WHEN** se define el modo de activación
- **THEN** no se usa `continue-on-error: true` ni advisory sin criterio de graduación

#### Scenario: Protected paths

- **WHEN** un test de security gate o contract test es flaky
- **THEN** NO se cuarentena (protected path)
