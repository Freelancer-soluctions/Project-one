# ci-e2e Specification

## Purpose

Contrato del job `e2e` de Playwright listo-para-activación: service container PostgreSQL idéntico al del job de integración, cache de browsers y `projects:` explícito. El job ya está completamente configurado en `ci.yml` pero permanece `if: false` — su activación queda explícitamente FUERA de alcance de este change (decisión del proposal); esta capability fija el contrato para cuando se active.

## Requirements

### Requirement: E2E job contract with PostgreSQL service container

The `e2e` job definition in `ci.yml` SHALL keep a `postgres:16-alpine` service container identical in shape to the one used by the `test-integration` job, with a `pg_isready` health check and a `prisma migrate deploy` step pointing `DATABASE_URL` at the service, so that when the job is activated the Playwright webServer can connect to a real database.

The job SHALL remain disabled and SHALL reach `ci-complete` through exactly one aggregator, `postbuild-tests-complete`, which lists `e2e` in its `needs` alongside `build-complete`, `test-integration` and `test-smoke`. No **prebuild** aggregator SHALL reference it.

#### Scenario: E2E job definition carries the full contract

- **WHEN** the `e2e` job definition in `ci.yml` is read
- **THEN** it declares a `postgres:16-alpine` service with `pg_isready` health options (`interval: 10s`, `timeout: 5s`, `retries: 5`)
- **AND** a `npx prisma migrate deploy` step runs with `DATABASE_URL` pointing to the service container
- **AND** the job carries `timeout-minutes: 15`

#### Scenario: Job stays disabled while out of scope

- **WHEN** this change is applied
- **THEN** the `e2e` job remains `if: false` (activation is an explicit non-goal until the service is stable)
- **AND** no **prebuild** aggregator — `prebuild-governance-complete`, `prebuild-quality-complete`, `prebuild-security-complete`, `prebuild-tests-complete` — references `e2e`
- **AND** `e2e` DOES appear in `postbuild-tests-complete.needs`, so the invariant above is not to be read as "`e2e` belongs to no aggregator": the job is gated post-build, not orphaned

#### Scenario: A skipped e2e does not void the post-build testing verdict

- **WHEN** `e2e` finalizes as `skipped` because it still declares `if: false`
- **THEN** `postbuild-tests-complete` executes anyway (`always()`) and treats the skipped member as passing
- **AND** its verdict continues to reflect `test-integration` and `test-smoke`

### Requirement: Playwright configuration with explicit projects array

The `e2e/playwright.config.js` file SHALL define an explicit `projects:` array declaring the `chromium` project, so CI runs a deterministic browser set instead of relying on defaults.

#### Scenario: Explicit chromium project declared

- **WHEN** `e2e/playwright.config.js` is read
- **THEN** it defines an explicit `projects:` array containing `{ name: 'chromium', use: { browserName: 'chromium', ... } }`
- **AND** `playwright test --project=chromium` is the invocation used by the job

### Requirement: Playwright browser caching

The `e2e` job SHALL cache Playwright browsers so Chromium is not re-downloaded on every run.

#### Scenario: Playwright browsers cached

- **WHEN** the `e2e` job runs after activation
- **THEN** Playwright browsers are cached (`~/.cache/ms-playwright`) with a key derived from the lockfile
- **AND** browsers are installed only on cache miss with `--with-deps` for system libraries

### Requirement: Job e2e desactivado por defecto

El job `e2e` SHALL permanecer desactivado (`if: false`) hasta una activación explícita; su skip permanente
SHALL estar autorizado en el agregador (`DISABLED_JOBS['postbuild-tests']`) y el job SHALL seguir en
`needs` de `postbuild-tests-complete`.

#### Scenario: Desactivado

- **WHEN** se ejecuta el pipeline sin una decisión de activación
- **THEN** el job `e2e` se salta
- **AND** `postbuild-tests-complete` autoriza ese skip y no falla

### Requirement: Precedencia del subset crítico

El subset `@critical` de Stage 4 SHALL ser propiedad de `ci-e2e-ephemeral-critical`; el job `e2e` completo
NO SHALL activarse mientras ese subset cubra Stage 4, para no duplicar riesgo ni tiempo de PR.

#### Scenario: Precedencia

- **WHEN** `e2e-critical` está activo en Stage 4
- **THEN** `e2e` permanece desactivado
- **AND** no se ejecutan dos suites E2E sobre el mismo cambio

### Requirement: Regresión completa en Stage 7

The `e2e` job in `ci.yml` SHALL remain disabled (`if: false`) for Stage 4. The complete E2E regression (negative
cases, validations, responsive and secondary modules) SHALL be implemented in Stage 7 via the `testing-e2e-regression`
job defined in change `ci-stage7-e2e-regression`. Stage 4 SHALL only run the `@critical` subset
(`ci-e2e-ephemeral-critical`).

#### Scenario: Regresión

- **WHEN** se necesita la regresión E2E completa
- **THEN** se ejecuta en Stage 7 sobre el entorno desplegado
- **AND** Stage 4 solo ejecuta los happy paths `@critical`

#### Scenario: Stage 4 e2e job remains disabled

- **WHEN** the CI pipeline runs on a PR
- **THEN** the `e2e` job in `ci.yml` remains disabled (`if: false`)

#### Scenario: Stage 7 runs full regression

- **WHEN** the Stage 7 post-deploy workflow runs
- **THEN** the `testing-e2e-regression` job executes the complete E2E suite against the deployed environment

### Requirement: Ruta de activación documentada

La activación del job `e2e` SHALL estar documentada con sus cambios exactos: quitar `if: false`, retirarlo
de `DISABLED_JOBS`, aplicar la cláusula TIA (diff-scoped + guard D7) y ajustar path-scope/agregador con
tests.

#### Scenario: Activación

- **WHEN** se decide activar el job `e2e`
- **THEN** se aplican los pasos documentados en `docs/ci-cd/e2e-activation.md`
- **AND** el agregador deja de autorizar su skip y `npm run test:scripts` pasa
