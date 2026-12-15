# Proposal: ci-stage5-versioning

## Why

Stage 5 PACKAGING publica la imagen por digest (Cambio 1), pero no crea versiones semánticas ni tags de git. Sin versionado, no hay trazabilidad de releases ni changelog automático. El `release.yml` actual usa changesets (no semantic-release) y está `disabled_manually`.

## What Changes

- Reescribir `release.yml` para usar **semantic-release `^25`** (compatible con Node 22.23.1 del repo) en vez de changesets.
- El job `version` corre `needs: [stage5-security-complete]` (solo si SECURITY pasó) y `if: success()`.
- Usar GitHub App token (`BOT_APP_PRIVATE_KEY`) con `contents:write, issues:write, pull-requests:write` para pushear a rama protegida.
- Configurar `npmPublish: false` (paquetes privados), `branches: ['main']`, `tagFormat: 'v${version}'`.
- Usar `@semantic-release/exec` `successCmd` para crear alias de versión en el registry in-workflow (`crane tag`), porque los tags creados con `GITHUB_TOKEN` no disparan otros workflows.
- Añadir `version` al agregador `stage5-packaging-complete` (needs: `publish`, `version`).

## Capabilities

### New Capabilities

- `stage5-versioning`: Versionado automático con semantic-release como último job gated, con alias in-workflow.

### Modified Capabilities

- `ci-release-workflow`: Migración de changesets a semantic-release.

## Impact

- Affected code: `.github/workflows/release.yml` (reescribir), `package.json` (añadir semantic-release deps), `.releaserc` o `release.config.js`.
- Dependencias: Cambio 1 (`ci-stage5-publish-gate`) — necesita el gate y publish existentes.

## Non-goals

- No se implementa inmutabilidad de tags (Cambio 3).
- No se implementa candidate-registry (Cambio 4).
- No se publica a npm (paquetes privados).
