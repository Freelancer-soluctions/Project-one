# Proposal

## Why

Stage 3 construye la imagen, la escanea con Trivy y genera el SBOM, pero no existe un **paquete de traspaso inmutable** que transporte la imagen (tar, amd64), el digest escaneado, el SBOM y el informe del scan hasta Stage 4 (que necesita la imagen para Testcontainers/E2E) ni hasta Stage 5 (que la publica y firma). Sin este paquete, Stage 4 tendría que reconstruir la imagen (rompe trazabilidad) o no tendría acceso al digest escaneado para el gate de Stage 5. Además, no existe el **gate de Stage 5** que verifique que el digest publicado sea idéntico al digest escaneado en Stage 3 — sin él, un atacante podría sustituir la imagen entre stages (TOCTOU).

## What Changes

- Reutilizar el tar ya exportado por el job `artifact-content-validation` de `build.yml` (formato `docker save`, `provenance: false`, `sbom: false`) como base del paquete de traspaso. No se crea un export duplicado (buildx no puede pushear y exportar un tar en la misma invocación, `build.yml:409-412`).
- Añadir un job `transfer-package` (o step collector) que descargue el tar de `artifact-content-validation`, calcule su digest de plataforma (load + inspect), lo compare con el digest del push (`steps.push.outputs.digest` del job `image`), y falle si no coinciden (fail-fast en Stage 3, antes de llegar a Stage 5).
- Generar un "manifiesto de digest" (archivo JSON, `digest-manifest.json`) en el job `image` que registre: `indexDigest` (de `steps.push.outputs.digest`), `platformDigest` (del tar, calculado en el collector), `commitSha`, `timestamp`, `trivyVersion`, `syftVersion`. El manifiesto se sube como parte del artifact.
- Subir el tar (reutilizado), el manifiesto de digest, el SBOM y el informe de scan como artifacts vinculados (multi-artifact scheme: un artifact por componente, vinculados por run ID y commit SHA). Un job collector descarga los tres y los re-sube como un único artifact inmutable `transfer-package` con retención ≥ SLA del pipeline (90 días mínimo).
- Añadir gate en Stage 5 (job de deploy/promoción, creado por este change como workflow mínimo o dependiente de un change futuro) que descargue el artifact `transfer-package`, lea `digest-manifest.json`, compare el `platformDigest` registrado con el digest de plataforma reportado por el push al registry (obtenido con `crane digest --platform linux/amd64` o `docker buildx imagetools inspect --format '{{.Manifest.Digest}}' --platform linux/amd64`), y falle (exit 1) si no coinciden (fail-closed).
- Verificar en el gate que la comparación es plataforma-a-plataforma (no índice-a-índice): el digest del index publicado con attestations ≠ digest del manifiesto de plataforma del tar.
- Documentar la alternativa de registry de candidatos (`crane copy @digest`) para entornos donde la igualdad tar→push no se garantice.
- Documentar las tres decisiones resueltas: multi-arch solo amd64; env vars nunca en el artifact (Stage 6 las inyecta en runtime); manifiesto de entradas eliminado como redundante (cubierto por version.json + etiquetas OCI + provenance mode=max; confirmar que mode=max no filtra build-args).
- Referenciar el change archivado `2026-12-05-ci-build-sbom-validation` para la validación CISA-2026 del SBOM (tolerante a supplier/producer vacío), ya implementada y archivada.
- Nota sobre Stage 4: el consumo del tar por Stage 4 (Testcontainers/E2E) se documenta como objetivo pero su implementación (wiring en ci.yml) se deja para un change separado o se añade como task en este change si el scope lo permite.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`: manifiesto de digest; nuevo job `transfer-package` collector), workflow de Stage 5 (gate de digest — creado o dependiente), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se cambia la herramienta de build ni el escaneo (Trivy/Syft se mantienen).
- No se migra a registry de candidatos (se documenta como alternativa, no se implementa).
- No se añade Harden-Runner (change separado `ci-build-harden-runner`).
- No se modifica el SBOM ni el scan (changes existentes).
- Stage 4 wiring (consumo del tar en ci.yml) se documenta como objetivo pero su implementación completa puede ser un change separado.

## Riesgos

- Alto (diseño): la igualdad de digest tar→push NO está contractualmente garantizada (re-serialización del manifiesto, re-compresión de capas). El gate debe verificarse en runtime, no asumirse. Mitigación: fail-closed + gate de determinismo en Stage 3 (comparar tar digest vs push digest antes de llegar a Stage 5) + documentar la alternativa de candidate registry.
- Medio: el artifact de tar puede ser grande (cientos de MB). Mitigación: retención configurable; `upload-artifact` v4/v7 comprime.
- Medio: el manifiesto de digest es JSON sin firma. Mitigación: Stage 5 también ejecuta `gh attestation verify` del digest (binds digest→commit, attestation ya publicada por el job `attest`).
- Medio: el SBOM y el informe de scan viajan en artifacts separados sin hashes en el manifiesto. Mitigación: añadir hashes de SBOM y scan report al manifiesto de digest para detectar tampering.
- Bajo: el manifiesto de digest debe generarse en el mismo job que el build para evitar TOCTOU. Mitigación: generar en el job `image` con `steps.push.outputs.digest`.

## Dependencias

- Requiere `ci-build-runner-hardening` (el digest sale del build aislado).
- Desbloquea: `ci-build-harden-runner` (opcional, independiente).
