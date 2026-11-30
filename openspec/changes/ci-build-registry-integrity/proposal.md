# Proposal

## Why

No hay verificación automatizada de que todas las URLs resueltas en `package-lock.json` apuntan al registro esperado (`registry.npmjs.org`). El `.npmrc` no declara `registry` explícito (usa el default de npm) y no hay scopes pineados, por lo que una desviación de fuente en el lockfile pasaría desapercibida; el Stage 2 del pipeline solo detecta vulnerabilidades, no la procedencia. Hoy el lockfile es 100% npmjs.org, pero sin gate automatizado la desviación pasa desapercibida. (La defensa real contra dependency confusion requiere scopes pineados y/o `npm ci`; este change aporta explicitud y detección automatizada de drift, no una defensa completa.)

## What Changes

- Añadir `registry=https://registry.npmjs.org/` explícito a `.npmrc` raíz (y documentar que no hay registro privado).
- Añadir un job CI (`registry-integrity`) que falle si aparece otra registry en `package-lock.json`.
- Documentar la decisión en `docs/CONTEXT-CICD.md` (sección de supply chain).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.npmrc` (raíz), `.github/workflows/ci.yml` (nuevo job), `docs/CONTEXT-CICD.md`.
- No API, schema, ni código de aplicación afectado.

## Non-goals

- No se introduce un registro privado (si se decide más adelante, se añaden scopes).
- No se cambia el gestor de paquetes (npm se mantiene).
- No se toca el pipeline de imagen (`build.yml`: jobs `image`/`trivy`/`validate`); la integridad del registry aplica al lockfile, no al build de imagen.

## Riesgos

- Bajo: el check puede tener falsos positivos si se añaden dependencias de git (URLs `git+https://`). Mitigación: excluir `git+` y paths de workspace (`apps/*`, `e2e`) del check, además de `file:`.
- Bajo: falsos negativos posibles si se reescribe `resolved` pero no se valida `integrity`; mitigación: el gate solo detecta drift de fuente, no sustituye a `npm audit`/OSV.
- Nota: el job se cablea al agregador `prebuild-security-complete` para que bloquee merges (el ruleset solo requiere `CI Complete`).

## Dependencias

- Ninguna. Change independiente.
