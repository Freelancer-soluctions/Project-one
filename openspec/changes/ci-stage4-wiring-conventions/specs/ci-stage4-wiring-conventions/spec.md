## Purpose

Convenciones transversales de Stage 4 (POST-BUILD INTEGRATE) centralizadas: wiring al agregador, consumo de artefacto,
evidencia y flaky protected paths, para que los 7 changes las referencien en lugar de reimplementarlas.

## ADDED Requirements

### Requirement: Wiring al agregador

Todo job nuevo de Stage 4 SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en
`scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.

#### Scenario: Wiring

- **WHEN** se añade un job nuevo al Stage 4
- **THEN** entra en `needs` de `postbuild-tests-complete`
- **AND** su path-scope se autoriza en `stage-aggregator-verdict.mjs`
- **AND** los tests `npm run test:scripts` pasan

### Requirement: Consumo del artefacto (transfer-package)

Los jobs que consumen la imagen del Stage 3 SHALL usar `transfer-package` (tar → `docker load`), mismo patrón que
`image-boot-smoke` (ci.yml:3784–3900), con polling al run de Build y presupuesto testado. No "digest publicado" (eso es
Stage 5).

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
