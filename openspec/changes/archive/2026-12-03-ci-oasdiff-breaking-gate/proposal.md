# Proposal

## Why

El pipeline CI/CD de Project One (monorepo Node.js/Express + React/Vite, GitHub Actions) ya implementa Spectral (`api-contract` job) para validar la calidad estática del spec OpenAPI, pero **no detecta cambios que rompen clientes existentes** (breaking changes) entre versiones del contrato. Spectral evalúa un solo spec; no evalúa el delta semántico entre base (main) y revisión (PR). El diagrama 23.3 y la caja QUALITY (build-time) del Stage 3 documentan "oasdiff (API breaking changes)" como **pendiente de implementar**, y el agregador `prebuild-quality-complete` no tiene un job de oasdiff. Sin este gate, un PR puede introducir un breaking change (eliminar un campo obligatorio, cambiar un tipo, quitar un endpoint) sin que nadie lo detecte hasta producción.

## What Changes

- Crear `.oasdiff.yaml` en la raíz del repo con política `fail-on: ERR` (gate bloqueante desde el día 1).
- Añadir job `api-breaking-changes` en `.github/workflows/ci.yml` (junto a `api-contract`, bloque ~2958), path-scoped `server` + `pull_request`, con guard de spec base ausente, `output-to-file` + upload-artifact como evidencia.
- Añadir `- api-breaking-changes` a `needs` de `prebuild-quality-complete` (línea ~3942) con comentario del cambio.
- Pin SHA de `oasdiff/oasdiff-action` (convención zizmor del repo).
- Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md`: quitar "[pendiente]" de líneas 2878 y 2939, actualizar matriz §23.3.2, y corregir §8182-8272 (URL `Tufin/oasdiff` → `oasdiff/oasdiff`, reemplazar YAML obsoleto).
- Actualizar `docs/CONTEXT-CICD.md` (sección api-contract) tras implementación.
- Añadir delta spec a `api-contract-linting` para el requisito de breaking changes.

## Capabilities

### New Capabilities

- `api-breaking-changes-gate`: Gate bloqueante en CI que detecta breaking changes en el contrato OpenAPI comparando la spec base (origin/main) contra la revisión (HEAD), usando oasdiff con `fail-on: ERR`, comentando en el PR y subiendo evidencia como artifact.

### Modified Capabilities

- `api-contract-linting`: Añadir requisito de que el pipeline detecte breaking changes entre versiones del contrato OpenAPI usando oasdiff, bloqueando el PR cuando se detecten cambios que rompen clientes existentes.

## Impact

- Affected code: `.github/workflows/ci.yml` (nuevo job `api-breaking-changes`, modificación de `prebuild-quality-complete.needs`), `.oasdiff.yaml` (nuevo archivo en raíz), `scripts/ci/quality-aggregator-verdict.mjs` (añadir `api-breaking-changes` a `SERVER_JOBS`), `scripts/ci/quality-aggregator-verdict.test.mjs` (añadir caso de test).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (líneas 2878, 2939, matriz §23.3.2, §8182-8272), `docs/CONTEXT-CICD.md` (sección api-contract).
- Affected specs: `openspec/specs/api-contract-linting/spec.md` (nuevo requisito de breaking changes).
- No API, schema Prisma ni código de aplicación. Cambio de CI/CD + documentación.

## Non-goals

- No se cambia la herramienta Spectral (sigue como `api-contract` job).
- No se añade una segunda invocación con `MISSING-VERSION-BUMP` (fase 2, opcional).
- No se sube a `fail-on: WARN` inicialmente (se mantiene en `ERR` para minimizar ruido; subir a WARN cuando la deuda baje).
- No se adopta oasdiff Pro (evaluar solo si el flujo de excepciones se vuelve frecuente).
- No se modifica el name congelado `Prebuild Quality Complete` ni el ruleset.

## Riesgos

- Bajo: el spec base (`origin/main:apps/server/openapi.yaml`) debe existir. Si no existe (primera vez), el guard sale con `exists=false` y el job se salta (no bloquea). En Project One el spec ya está commiteado en main.
- Bajo: exit code 102 (spec no parseable) falla el job → bloquea el PR. Mitigación: el spec ya pasa Spectral en `api-contract`, así que debería parsearse.
- Medio: `pull-requests: write` necesario para comentario en PR. Mitigación: si no se otorga, el link cae al job summary (funciona igual).
- Bajo: pin SHA de `oasdiff/oasdiff-action` (convención zizmor). Mitigación: usar `@v0` si se acepta tag móvil.

## Dependencias

- Depende de `api-contract-linting` (spec existente) y del job `api-contract` (ya implementado).
- Depende de `apps/server/openapi.yaml` commiteado en main (fuente de verdad).
- Independiente de otros changes CI/CD. No toca código de aplicación.
