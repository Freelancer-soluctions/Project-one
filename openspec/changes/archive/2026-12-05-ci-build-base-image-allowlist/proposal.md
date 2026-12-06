# Proposal

## Why

NIST 800-190 (4.1.5) pide mantener listas de imágenes y registros permitidos. Hoy la aprobación de la imagen base es implícita: digest pin (`Dockerfile:23`) + hash baseline en `config-drift` (`.github/config-baseline.json`). No existe una lista explícita de imágenes base aprobadas con owner y fecha de aprobación. Sin ella, un cambio de base image pasa desapercibido hasta que el hash del Dockerfile cambia.

## What Changes

- Crear `.github/approved-base-images.json` con la lista de imágenes base aprobadas (imagen, digest, owner, fecha de aprobación).
- Añadir un step al job `config-drift` de `ci.yml` que verifique que la imagen base del Dockerfile está en la lista aprobada, apoyado en `scripts/ci/validate-base-image.mjs` (con tests).
- El step falla (exit 1) si la base no está en la lista o si el digest cambió sin actualizar la lista (blocking desde día uno).
- Documentar en `docs/CONTEXT-CICD.md` §29.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/approved-base-images.json` (nuevo), `scripts/ci/validate-base-image.mjs` + `.test.mjs` (nuevo), `.github/workflows/ci.yml` (job `config-drift`), `docs/CONTEXT-CICD.md` §17 y §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se cambia el Dockerfile ni la estrategia de base image.
- No se introduce un registro privado.

## Riesgos

- Bajo: el step puede dar falsos positivos si se añade una nueva base image sin actualizar la lista. Mitigación: el error es accionable (indica cómo actualizar).

## Dependencias

- Ninguna. Change independiente. Requiere que `config-drift` ya exista (implementado).
