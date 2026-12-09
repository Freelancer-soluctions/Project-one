# Proposal

## Why

El pipeline no verifica que las etiquetas OCI de la imagen Docker (org.opencontainers.image.revision, .created, .source, .version) sean coherentes con el commit que la construyó, ni que version.json dentro de la imagen coincida con esas etiquetas. La especificación OCI define las claves estándar pero no prescribe la comprobación de coherencia — es una aserción de diseño propio. El doc lista "Etiquetas OCI y version.json coherentes con el commit" en la caja QUALITY (build-time); la caja no usa items numerados. Este change implementa la verificación como gate bloqueante.

## What Changes

- Crear job `oci-labels-version-coherence` en build.yml (post-build, blocking) con la lógica en
  `scripts/ci/verify-image-metadata.mjs` (testeable sin Docker), que:
  - En todos los eventos: coteja `version.json` (extraído del tar que ya produce `artifact-content-validation`) con el
    commit y la fecha del commit.
  - Con imagen publicada (push/merge queue): `docker pull` por digest y coteja las etiquetas OCI (revision, created,
    source, version) con el commit, `version.json` y el tag de release.
- Cablear al agregador `build-quality-complete`.
- Actualizar doc para reflejar implementación.

## Capabilities

### New Capabilities

(none — este change implementa un job de verificación sin cambio de comportamiento del sistema)

### Modified Capabilities

(none — no hay cambios de comportamiento; el job es de verificación)

## Impact

- Affected workflows: `.github/workflows/build.yml` (nuevo job `oci-labels-version-coherence`).
- Affected scripts: `scripts/ci/verify-image-metadata.mjs` (nuevo) + test.
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md`, `docs/CONTEXT-CICD.md`, `docs/learning/quality-policy.md`.
- No cambios en código de aplicación ni en dependencias.

## Non-goals

- No generar las etiquetas OCI (eso se hace en el Dockerfile/build, ya implementado parcialmente).
- No generar version.json (eso se hace en el build, ya implementado parcialmente).
- No añadir SLSA provenance (ya existe en artifact stage).

## Riesgos

- Bajo: el job depende de que la imagen tenga `version.json` (falla con mensaje claro si falta).
- Bajo: `version.json` se lee del tar en streaming (no requiere `docker create`/`docker cp` ni cleanup de contenedores).
- Medio: en PRs la imagen no se publica, así que las etiquetas OCI solo se verifican en push/merge queue.
- Bajo: el commit debe estar en el checkout (`fetch-depth: 0`).

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación).
- Depende de `ci-artifact-content-validation` (crea el agregador `build-quality-complete`).
- Independiente de otros changes CI/CD (excepto el agregador).
