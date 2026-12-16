# Design: ci-stage5-versioning

## Context

Stage 5 PACKAGING publica la imagen por digest (Cambio 1) pero no crea versiones semánticas. El repo usa changesets (`release.yml` con `changesets/action@v1`, `disabled_manually`). La convención del repo es `v${version}` para tags de git.

**Decisión clave:** semantic-release `^25` (no v26) porque v26 requiere Node ≥26.13 y el repo usa Node 22.23.1. El release job puede aislar Node 26 si se prefiere v26, pero `^25` es más simple.

**Problema de tokens:** `GITHUB_TOKEN` no puede pushear a rama protegida (main tiene ruleset). Se necesita GitHub App token (`APP_PRIVATE_KEY`), mismo patrón que changesets ya usa.

**Problema de re-trigger:** Los tags creados por semantic-release con `GITHUB_TOKEN` no disparan `build.yml` (`on.push.tags: ['v*.*.*']`). Solución: crear el alias de versión en el registry **in-workflow** con `crane tag` (no depende del trigger de tag).

## Decisions

### D1: semantic-release ^25 (no v26)

- **Decisión:** Usar `semantic-release@^25` (requiere Node ^22.14.0 || >=24.10.0, compatible con Node 22.23.1).
- **Rationale:** Evita añadir Node 26 como dependencia aislada. v26 requiere Node ≥26.13.
- **Alternativa:** v26 con `node-version: '26'` en el release job. Viable pero añade complejidad.

### D2: GitHub App token para rama protegida

- **Decisión:** Usar `actions/create-github-app-token@v2` con `APP_PRIVATE_KEY` (ya existe en el repo para changesets).
- **Rationale:** `GITHUB_TOKEN` no puede pushear a main (ruleset). El GitHub App token tiene `contents:write, issues:write, pull-requests:write`.
- **NOTA:** Tags creados por App token SI disparan `build.yml` on.push.tags — el build re-ejecuta pero no re-publica porque publish esta gated por transfer-gate; documentar como aceptado.
- **Prerequisito:** El GitHub App debe estar en la lista de bypass del ruleset de rama `main` (restrict creations/updates) para que semantic-release pueda pushear el commit de CHANGELOG a main protegida.

### D3: Alias in-workflow con crane tag

- **Decisión:** `@semantic-release/exec` `successCmd` ejecuta `crane tag $IMAGE $VERSION && crane tag $IMAGE ${MAJOR}.${MINOR}`.
- **Rationale:** El tag de git creado por semantic-release no dispara workflows (GITHUB_TOKEN). El alias de versión en el registry se crea en el mismo job, sin depender de triggers externos.
- **Riesgo:** Si el job falla después de crear el tag de git pero antes del alias, el tag existe sin alias. Mitigación: aceptar como riesgo residual (drift detection de Cambio 3 lo detecta) + `--dry-run` para verificar antes. NOTA: `@semantic-release/exec successCmd` corre en el lifecycle `success`, DESPUÉS de que `@semantic-release/git`/`@semantic-release/github` hayan pusheado el tag — no es posible crear el alias antes del tag.

### D4: verify then release

- **Decisión:** El job `version` ejecuta `npx semantic-release --dry-run` primero, luego `npx semantic-release`.
- **Rationale:** Fail-fast: si el dry-run falla (ej: no hay commits convencionales), no se crea ningún tag ni alias.

## Estructura del job

```yaml
version:
  name: Stage 5 Version
  needs: [stage5-security-complete]
  if: success()
  runs-on: ubuntu-latest
  timeout-minutes: 10
  permissions:
    contents: read
  steps:
    - uses: actions/checkout@v5
      with: { fetch-depth: 0, persist-credentials: false }
    - uses: actions/setup-node@v4
      with: { node-version: '22.23.1' }
    - uses: actions/create-github-app-token@v2
      id: app-token
      with:
        app-id: ${{ secrets.APP_ID }}
        private-key: ${{ secrets.APP_PRIVATE_KEY }}
    - run: npm ci
    - run: npx semantic-release --dry-run
      env: { GITHUB_TOKEN: ${{ steps.app-token.outputs.token }} }
    - run: npx semantic-release
      env: { GITHUB_TOKEN: ${{ steps.app-token.outputs.token }} }
```

## Configuración semantic-release

```json
{
  "branches": ["main"],
  "tagFormat": "v${version}",
  "plugins": [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    "@semantic-release/changelog",
    [
      "@semantic-release/exec",
      {
        "successCmd": "crane tag $IMAGE $VERSION && crane tag $IMAGE ${MAJOR}.${MINOR}"
      }
    ],
    "@semantic-release/github",
    [
      "@semantic-release/git",
      {
        "assets": ["CHANGELOG.md"],
        "message": "chore(release): ${nextRelease.version} [skip ci]"
      }
    ]
  ]
}
```
